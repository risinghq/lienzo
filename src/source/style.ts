import type { __unstable__loadDesignSystem } from "@tailwindcss/node";
import type { Container } from "postcss";
import type { Breakpoint, StyleDeclaration } from "../protocol.ts";
import { classesOf } from "./tailwind.ts";
import { parseCss } from "./css.ts";
import { refuse, type Refusal } from "./refusal.ts";

// Tailwind as one stylesheet configures it: theme, utilities and variants.
export type DesignSystem = Awaited<ReturnType<typeof __unstable__loadDesignSystem>>;

// A CSS property name, custom properties included.
const PROPERTY = /^(--)?[a-zA-Z][\w-]*$/;

// The root font size Tailwind's rem values assume.
const REM = 16;

// A class as its variants and its utility: `md:hover:p-4` is `md:hover` and
// `p-4`, `p-4` is "" and `p-4`. Undefined when Tailwind does not know it.
function split(
  design: DesignSystem,
  name: string,
): { variant: string; utility: string } | undefined {
  const candidate = design.parseCandidate(name)[0];
  if (!candidate) return undefined;

  const utility = design.printCandidate({ ...candidate, variants: [] });
  const variant =
    name.length > utility.length ? name.slice(0, name.length - utility.length - 1) : "";

  return { variant, utility };
}

// Tailwind writes a theme value as `var(--spacing)`; the theme states it.
function resolved(design: DesignSystem, value: string): string {
  return value.replace(/var\((--[\w-]+)\)/g, (whole, name: string) => {
    return design.resolveThemeValue(name) ?? whole;
  });
}

// Inside an at-rule of the utility's own: `@property`, which registers
// Tailwind's variables, or `@media`, as `container` sets its `max-width` per
// breakpoint.
function nested(node: Container | undefined): boolean {
  if (!node || node.type === "root") return false;

  return node.type === "atrule" || nested(node.parent as Container | undefined);
}

// Each property a class list sets, with the class and its variant, in the
// list's order. The utility is read without its variants, so a declaration
// holds wherever the variant does. Tailwind's internal `--tw-*` variables and
// what a utility sets only on some screens are left out.
export function declarationsOf(design: DesignSystem, list: string): StyleDeclaration[] {
  const found: StyleDeclaration[] = [];

  for (const name of classesOf(list)) {
    const parts = split(design, name);
    const css = parts && design.candidatesToCss([parts.utility])[0];
    if (!parts || !css) continue;

    const { variant } = parts;

    parseCss(name, css).walkDecls((declaration) => {
      if (declaration.prop.startsWith("--tw-") || nested(declaration.parent)) return;

      found.push({
        property: declaration.prop,
        value: resolved(design, declaration.value),
        variant,
        class: name,
      });
    });
  }

  return found;
}

// Tailwind reads `_` in an arbitrary value as a space, and `\_` as `_`.
function arbitrary(value: string): string {
  return value.trim().replaceAll("_", "\\_").replace(/\s+/g, "_");
}

// The class that sets one property under a variant, as the project's theme
// names it: `padding: 16px` is `p-4`, `color: #0f172a` is `text-brand` when
// the theme holds that colour. A value no utility names stays an arbitrary
// property, `[scroll-snap-type:x]`.
export function classFor(
  design: DesignSystem,
  property: string,
  value: string,
  variant: string,
): { ok: true; name: string } | Refusal {
  const name = property.trim();
  if (!PROPERTY.test(name)) return refuse(`"${property}" cannot be a property`);
  if (!value.trim() || /[;{}]/.test(value))
    return refuse(`"${value}" cannot be a value of ${name}`);

  const written = `${variant ? `${variant}:` : ""}[${name}:${arbitrary(value)}]`;
  if (!design.candidatesToCss([written])[0]) {
    const where = variant ? ` under the variant ${variant}` : "";
    return refuse(`Tailwind cannot write ${name}: ${value.trim()}${where}`);
  }

  return { ok: true, name: design.canonicalizeCandidates([written], { rem: REM })[0] ?? written };
}

// The list without the classes that set a property under a variant.
export function withoutProperty(
  design: DesignSystem,
  list: string,
  property: string,
  variant: string,
): string {
  const setting = new Set(
    declarationsOf(design, list)
      .filter((declaration) => declaration.property === property && declaration.variant === variant)
      .map((declaration) => declaration.class),
  );

  return classesOf(list)
    .filter((name) => !setting.has(name))
    .join(" ");
}

function pixels(length: string): number | undefined {
  const match = /^([\d.]+)(px|rem)$/.exec(length.trim());
  if (!match) return undefined;

  return Number(match[1]) * (match[2] === "rem" ? REM : 1);
}

// The theme's breakpoints, narrowest first. One stated in a unit other than
// px or rem is left out: no frame width compares to it.
export function breakpointsOf(design: DesignSystem): Breakpoint[] {
  const found: Breakpoint[] = [];

  for (const [name, value] of design.theme.namespace("--breakpoint")) {
    const width = pixels(value);
    if (name !== null && width !== undefined) found.push({ name, width });
  }

  return found.sort((a, b) => a.width - b.width);
}
