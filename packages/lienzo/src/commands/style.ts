import { designOf, type Design } from "../project/design.ts";
import { sourceFiles } from "../project/files.ts";
import type { Project } from "../project/project.ts";
import type { Breakpoint, Result, StyleData } from "../protocol.ts";
import { COMMON_WIDTHS, minWidths, type MinWidth } from "../source/breakpoints.ts";
import { tagAt } from "../source/language.ts";
import { moduleClass } from "../source/modules.ts";
import { refuse, type Refusal } from "../source/refusal.ts";
import { patchRule, patchRuleFrom, ruleOf } from "../source/rules.ts";
import {
  breakpointsOf,
  classFor,
  declarationsOf,
  replacedBy,
  withoutProperty,
} from "../source/style.ts";
import { withClass } from "../source/tailwind.ts";
import { editClasses } from "./class.ts";
import { AT, need, type Command } from "./command.ts";
import { editFile, open, read } from "./file.ts";

// What sets an element's style: the Tailwind utilities of a class list the
// source states, or the CSS module rule its class attribute names.
type Styled =
  | { ok: true; source: "tailwind"; design: Design; list: string }
  | { ok: true; source: "rule"; file: string; selector: string }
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
  if (rule.ok) return { ...rule, source: "rule" };

  const why = !classes.ok
    ? classes.reason
    : project.tailwind
      ? "no stylesheet of the project imports tailwindcss"
      : "the project does not declare tailwindcss";

  return refuse(`${why}, and ${rule.reason}`);
}

// The min-width queries the project's stylesheets state, those of `first`
// before the rest.
async function statedWidths(project: Project, first: string): Promise<MinWidth[]> {
  const files = new Set([first, ...(await sourceFiles(project.root, ".css"))]);
  const sheets = await Promise.all([...files].map((file) => read(project, file)));

  return sheets.flatMap(({ source }, at) => minWidths([...files][at]!, source));
}

function unnamedBreakpoints(stated: MinWidth[]): Breakpoint[] {
  const widths = stated.length > 0 ? stated.map(({ width }) => width) : COMMON_WIDTHS;

  return [...new Set(widths)].sort((a, b) => a - b).map((width) => ({ name: "", width }));
}

// The Tailwind variant that holds from the width up: the theme's name for it,
// or the width itself.
function variantFrom({ system }: Design, width: number): string {
  const named = breakpointsOf(system).find((breakpoint) => breakpoint.width === width);

  return named?.name ?? `min-[${width}px]`;
}

async function setRuleFrom(
  project: Project,
  { file, selector }: { file: string; selector: string },
  property: string,
  value: string,
  width: number,
): Promise<Result> {
  const known = (await statedWidths(project, file)).find((stated) => stated.width === width);
  const from = known ?? { width, query: `(min-width: ${width}px)` };

  return editFile(project, file, (source) =>
    patchRuleFrom(file, source, selector, property, value, from),
  );
}

const VARIANT = "a Tailwind variant such as md or md:hover; the style then holds only under it";
const BREAKPOINT =
  "a width in px, such as 768; the style then holds from that width up, in a new @media block when the CSS module rule has none";

export const styleGet: Command = {
  name: "style.get",
  does: "Reads the CSS properties an element's Tailwind classes or CSS module rule set, with the variant each holds under.",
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
      file: styled.file,
      line: rule.line,
      selector: styled.selector,
      declarations: rule.declarations.map((declaration) => ({ ...declaration, variant: "" })),
      breakpoints: unnamedBreakpoints(await statedWidths(project, styled.file)),
    };

    return { ok: true, changed: [], data };
  },
};

export const styleSet: Command = {
  name: "style.set",
  does: "Sets a CSS property of an element. With Tailwind it writes the utility the theme names for the value, replacing the classes it overrides; otherwise it writes the element's CSS module rule. An empty value removes the Tailwind classes that set the property.",
  params: { at: AT, property: "the property, for example padding-top", value: "the new value" },
  optional: { variant: VARIANT, breakpoint: BREAKPOINT },

  async run(project, params): Promise<Result> {
    const at = need(params, "at");
    const property = need(params, "property").trim();
    const value = need(params, "value");
    const under = params.variant?.trim() ?? "";
    const width = params.breakpoint === undefined ? undefined : Number(params.breakpoint);
    if (width !== undefined && !(width > 0 && Number.isFinite(width))) {
      return refuse(`"${params.breakpoint}" is not a width in px`);
    }

    const styled = await styledBy(project, at);
    if (!styled.ok) return styled;

    if (styled.source === "rule") {
      if (under) return refuse(`a variant needs Tailwind: ${styled.selector} is a CSS module rule`);
      if (width !== undefined) return setRuleFrom(project, styled, property, value, width);

      return editFile(project, styled.file, (source) =>
        patchRule(styled.file, source, styled.selector, property, value),
      );
    }

    const { system, canonical } = styled.design;
    const from = width === undefined ? "" : variantFrom(styled.design, width);
    const variant = [from, under].filter(Boolean).join(":");

    if (!value.trim()) {
      return editClasses(project, at, (list) => withoutProperty(system, list, property, variant));
    }

    const added = await classFor(system, canonical, property, value, variant);
    if (!added.ok) return added;

    const result = await editClasses(project, at, (list) =>
      withClass(list, added.name, replacedBy(system, list, added.name)),
    );

    return result.ok ? { ...result, data: { class: added.name } } : result;
  },
};
