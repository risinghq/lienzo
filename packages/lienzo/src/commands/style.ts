import { designOf, type Design } from "../project/design.ts";
import type { Project } from "../project/project.ts";
import type { Result, StyleData } from "../protocol.ts";
import { tagAt } from "../source/language.ts";
import { moduleClass } from "../source/modules.ts";
import { refuse, type Refusal } from "../source/refusal.ts";
import { ruleOf } from "../source/rules.ts";
import {
  breakpointsOf,
  classFor,
  declarationsOf,
  replacedBy,
  shadowColorsIn,
  utilitiesOf,
  withoutProperty,
} from "../source/style.ts";
import { withClass } from "../source/tailwind.ts";
import { editClasses } from "./class.ts";
import { AT, need, setTitle, type Command } from "./command.ts";
import { open, read } from "./file.ts";
import { plainRule } from "./plain.ts";
import { setRule } from "./rule.ts";
import { BREAKPOINT, ruleBreakpoints, widthIn } from "./widths.ts";

// What sets an element's style: the Tailwind utilities of a class list the
// source states, the CSS module rule its class attribute names, or the rule
// whose selector it meets.
type Styled =
  | { ok: true; source: "tailwind"; design: Design; list: string }
  | { ok: true; source: "rule"; by: "module" | "selector"; file: string; selector: string }
  | Refusal;

async function styledBy(project: Project, at: string): Promise<Styled> {
  const { location, source } = await open(project, at);

  const tag = tagAt(source, location);
  if (!tag.ok) return tag;

  const classes = tag.classes(project.classAttribute);
  const design =
    project.tailwind && classes.ok ? await designOf(project, location.file) : undefined;
  if (design && classes.ok) return { ok: true, source: "tailwind", design, list: classes.value };

  const rule = moduleClass(source, location, project.classAttribute);
  if (rule.ok) return { ...rule, source: "rule", by: "module" };

  const plain = classes.ok ? await plainRule(project, location, source) : undefined;
  if (plain?.ok) return { ...plain, source: "rule", by: "selector" };
  if (plain) return plain;

  const why = !classes.ok
    ? classes.reason
    : project.tailwind
      ? "no stylesheet of the project imports tailwindcss"
      : "the project does not declare tailwindcss";

  const met = classes.ok ? ", and no rule of the project's stylesheets selects it" : "";

  return refuse(`${why}, and ${rule.reason}${met}`);
}

// The Tailwind variant that holds from the width up: the theme's name for it,
// or the width itself.
function variantFrom({ system }: Design, width: number): string {
  const named = breakpointsOf(system).find((breakpoint) => breakpoint.width === width);

  return named?.name ?? `min-[${width}px]`;
}

const VARIANT = "a Tailwind variant such as md or md:hover; the style then holds only under it";

export const styleGet: Command = {
  name: "style.get",
  does: "Reads the CSS properties an element's Tailwind classes or CSS rule set, with the variant each holds under. The rule is the one its CSS module class names, or the most specific one of the project's stylesheets that the source shows it meets.",
  params: { at: AT },
  reads: true,

  async run(project, params) {
    const styled = await styledBy(project, need(params, "at"));
    if (!styled.ok) return styled;

    if (styled.source === "tailwind") {
      const { system, warm } = styled.design;
      // An edit usually follows a selection. A command-line read ends here.
      if (project.session) warm();

      const data: StyleData = {
        source: "tailwind",
        utilities: utilitiesOf(system, styled.list),
        declarations: declarationsOf(system, styled.list),
        breakpoints: breakpointsOf(system),
      };

      return { ok: true, changed: [], data };
    }

    const { source } = await read(project, styled.file);
    const rule = ruleOf(styled.file, source, styled.selector);
    if (!rule.ok) return rule;

    const data: StyleData = {
      source: "rule",
      by: styled.by,
      file: styled.file,
      line: rule.line,
      selector: styled.selector,
      declarations: rule.declarations.map((declaration) => ({ ...declaration, variant: "" })),
      breakpoints: await ruleBreakpoints(project, styled.file),
    };

    return { ok: true, changed: [], data };
  },
};

export const styleSet: Command = {
  name: "style.set",
  title: ({ property, value }) => setTitle(property, value),
  does: "Sets a CSS property of an element. With Tailwind it writes the utility the theme names for the value, replacing the classes it overrides; otherwise it writes the element's CSS rule, which other elements can share, and answers with its file and selector. An empty value removes the Tailwind classes that set the property, or its declaration in the rule.",
  params: { at: AT, property: "the property, for example padding-top", value: "the new value" },
  optional: { variant: VARIANT, breakpoint: BREAKPOINT },

  async run(project, params): Promise<Result> {
    const at = need(params, "at");
    const property = need(params, "property").trim();
    const value = need(params, "value");
    const under = params.variant?.trim() ?? "";

    const styled = await styledBy(project, at);
    if (!styled.ok) return styled;

    if (styled.source === "rule") {
      if (under) return refuse(`a variant needs Tailwind: ${styled.selector} is a CSS rule`);

      const { file, selector } = styled;

      const rule = { file, selector, condition: "" };
      const result = await setRule(project, rule, property, value, params.breakpoint);

      // Other elements can share the rule, so the caller hears which it was.
      return result.ok ? { ...result, data: { file, selector } } : result;
    }

    const width = params.breakpoint === undefined ? undefined : widthIn(params.breakpoint);
    if (params.breakpoint !== undefined && width === undefined) {
      return refuse(`"${params.breakpoint}" is not a width in px`);
    }

    const { system, canonical } = styled.design;
    const from = width === undefined ? "" : variantFrom(styled.design, width);
    const variant = [from, under].filter(Boolean).join(":");

    if (!value.trim()) {
      return editClasses(project, at, (list) => withoutProperty(system, list, property, variant));
    }

    const added = await classFor(system, canonical, property, value, variant);
    if (!added.ok) return added;

    const hasOwnColors = property === "box-shadow" && added.name.includes("shadow-[");
    const result = await editClasses(project, at, (list) => {
      const replaced = replacedBy(system, list, added.name);
      const colors = hasOwnColors ? shadowColorsIn(system, list, variant) : [];

      return withClass(list, added.name, new Set([...replaced, ...colors]));
    });

    return result.ok ? { ...result, data: { class: added.name } } : result;
  },
};
