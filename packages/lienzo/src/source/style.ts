import type { __unstable__loadDesignSystem } from "@tailwindcss/node";
import type { Container, Rule } from "postcss";
import type { Breakpoint, StyleDeclaration } from "../protocol.ts";
import { classesOf } from "./tailwind.ts";
import { parseCss } from "./css.ts";
import { refuse, type Refusal } from "./refusal.ts";
import { REM } from "./rem.ts";

// Tailwind as one stylesheet configures it: theme, utilities and variants.
export type DesignSystem = Awaited<ReturnType<typeof __unstable__loadDesignSystem>>;

// A CSS property name, custom properties included.
const PROPERTY = /^(--)?[a-zA-Z][\w-]*$/;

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

// A class's CSS and each theme value it uses, through other theme values too.
function cssOf(design: DesignSystem, name: string): string {
  const parts = new Set([design.candidatesToCss([name])[0] ?? ""]);

  for (const part of parts) {
    for (const [variable] of part.matchAll(/--[\w-]+/g)) {
      const value = design.resolveThemeValue(variable);
      if (value !== undefined) parts.add(`${variable}: ${value}`);
    }
  }

  return [...parts].join("\n");
}

// Whether a class means the same in two designs, such as before and after an
// edit of the theme.
export const isSameIn = (one: DesignSystem, other: DesignSystem, name: string) =>
  cssOf(one, name) === cssOf(other, name);

// A selector of one class and nothing more, escapes included: `.w-1\/2`.
const ONE_CLASS = /^\.(?:\\[\da-f]+ |\\.|[^\s\\:>+~,])+$/i;

// Whether a utility's declarations here hold for its element at any width. Not
// in `@property`, which registers Tailwind's variables, nor in `@media`, as
// `container` sets its `max-width` per breakpoint, nor in a rule for another
// element, as `placeholder-white` sets the colour of `::placeholder`.
function isOwnRule(node: Container | undefined): boolean {
  return (
    node?.type === "rule" && node.parent?.type === "root" && ONE_CLASS.test((node as Rule).selector)
  );
}

// The classes of a list that Tailwind writes CSS for, in the order of its
// stylesheet: `p-4` before the `px-2` that overrides it.
export function utilitiesOf(design: DesignSystem, list: string): string[] {
  const known = design
    .getClassOrder(classesOf(list))
    .flatMap(([name, order]) => (order === null ? [] : [{ name, order }]));

  return known
    .toSorted((one, other) => Number(one.order > other.order) - Number(one.order < other.order))
    .map(({ name }) => name);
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
      if (declaration.prop.startsWith("--tw-") || !isOwnRule(declaration.parent)) return;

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
export async function classFor(
  design: DesignSystem,
  canonicalOf: (candidate: string) => Promise<string>,
  property: string,
  value: string,
  variant: string,
): Promise<{ ok: true; name: string } | Refusal> {
  const name = property.trim();
  if (!PROPERTY.test(name)) return refuse(`"${property}" cannot be a property`);
  if (!value.trim() || /[;{}]/.test(value))
    return refuse(`"${value}" cannot be a value of ${name}`);

  const written = `${variant ? `${variant}:` : ""}[${name}:${arbitrary(value)}]`;
  if (!design.candidatesToCss([written])[0]) {
    const where = variant ? ` under the variant ${variant}` : "";
    return refuse(`Tailwind cannot write ${name}: ${value.trim()}${where}`);
  }

  const under = (utility: string) => (variant ? `${variant}:${utility}` : utility);

  // The theme alone names a token, so one does not wait for Tailwind's index.
  const size = name === "font-size" ? textSize(design, value) : undefined;
  const themed = utilityOf(design, name, size ?? value.trim());
  if (themed) return { ok: true, name: under(themed) };

  return { ok: true, name: await canonicalOf(written) };
}

// The theme's text size of a length, as its variable: `60px` is
// `var(--text-6xl)`. Tailwind does not canonicalize to it, since the utility
// sets a line height too.
function textSize(design: DesignSystem, value: string): string | undefined {
  const wanted = pixels(value);
  if (wanted === undefined) return undefined;

  for (const [name, length] of design.theme.namespace("--text")) {
    if (name !== null && pixels(length) === wanted) return `var(--text-${name})`;
  }

  return undefined;
}

// A utility's own declarations, as Tailwind writes them.
function statedBy(design: DesignSystem, utility: string): { property: string; value: string }[] {
  const css = design.candidatesToCss([utility])[0];
  const found: { property: string; value: string }[] = [];

  if (css) {
    parseCss(utility, css).walkDecls((declaration) => {
      if (declaration.prop.startsWith("--tw-") || !isOwnRule(declaration.parent)) return;
      found.push({ property: declaration.prop, value: declaration.value });
    });
  }

  return found;
}

// The utility that gives a property a theme variable: `pt-gutter` for
// `padding-top: var(--spacing-gutter)`. A text size sets its paired line height
// too, as `var(--text-lg--line-height)`.
function utilityOf(design: DesignSystem, property: string, value: string): string | undefined {
  const variable = /^var\((--\w+-[\w-]+)\)$/.exec(value)?.[1];
  if (!variable) return undefined;

  const ending = variable.slice(variable.lastIndexOf("-"));

  return design
    .getClassList()
    .map(([name]) => name)
    .filter((name) => name.endsWith(ending))
    .find((name) => {
      const stated = statedBy(design, name);

      return (
        stated.some((one) => one.property === property && one.value === value) &&
        stated.every((one) => one.property === property || one.value.includes(`${variable}--`))
      );
    });
}

// The classes of a list that `added` leaves nothing to do, for the names of the
// project's theme, which `withClass` cannot know: `pt-gutter` under `pt-4`. A
// utility that composes with others through `--tw-*` variables, as `ring-2`
// does with `shadow-lg` and `leading-none` with `text-6xl`, still has its part.
export function replacedBy(design: DesignSystem, list: string, added: string): Set<string> {
  const covering = split(design, added);
  if (!covering) return new Set();

  const covers = statedBy(design, covering.utility);
  const covered = new Set(covers.map((one) => one.property));
  const reads = new Set(
    covers.flatMap(({ value }) => [...value.matchAll(/var\((--tw-[\w-]+)/g)].map((one) => one[1]!)),
  );

  return new Set(
    classesOf(list).filter((name) => {
      const parts = split(design, name);
      if (!parts || parts.variant !== covering.variant) return false;
      if (variablesOf(design, parts.utility).some((one) => reads.has(one))) return false;

      const stated = statedBy(design, parts.utility);

      return (
        stated.length > 0 &&
        stated.every((one) => covered.has(one.property) && !one.value.includes("--tw-"))
      );
    }),
  );
}

// The `--tw-*` variables a utility sets, which others read.
function variablesOf(design: DesignSystem, utility: string): string[] {
  const css = design.candidatesToCss([utility])[0];
  const found: string[] = [];

  if (css) {
    parseCss(utility, css).walkDecls(/^--tw-/, ({ prop }) => {
      found.push(prop);
    });
  }

  return found;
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
