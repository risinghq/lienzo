import path from "node:path";
import type { Project } from "../project/project.ts";
import type { Breakpoint, Result, RuleData } from "../protocol.ts";
import { holdsCss } from "../source/blocks.ts";
import { moduleClass } from "../source/modules.ts";
import { refuse, type Refusal } from "../source/refusal.ts";
import { originOf, patchRule, patchRuleFrom, ruleOf, selectorAt } from "../source/rules.ts";
import { AT, need, setTitle, type Command, type Params } from "./command.ts";
import { editFile, open, read } from "./file.ts";
import { BREAKPOINT, queryFrom, ruleBreakpoints, widthIn } from "./widths.ts";

type RuleName = { file: string; selector: string; condition: string };
type Addressed = ({ ok: true } & RuleName) | Refusal;

// The rule a command names: by an element whose class is one CSS module class,
// or by its stylesheet and selector.
async function addressed(project: Project, params: Params): Promise<Addressed> {
  if (params.at !== undefined) {
    const { location, source } = await open(project, params.at);

    const rule = moduleClass(source, location, project.classAttribute);

    return rule.ok ? { ...rule, condition: "" } : rule;
  }

  if (params.file === undefined || params.selector === undefined) {
    return refuse("name the rule with at, or with file and selector");
  }

  const condition = params.condition ?? "";

  return { ok: true, file: params.file, selector: params.selector, condition };
}

type BreakpointsOf = (file: string) => Promise<Breakpoint[]>;

async function dataOf(
  project: Project,
  { file, selector, condition }: RuleName,
  breakpointsOf: BreakpointsOf = (sheet) => ruleBreakpoints(project, sheet),
) {
  const { source } = await read(project, file);
  const rule = ruleOf(file, source, selector, condition);
  if (!rule.ok) return rule;

  const { line, declarations } = rule;
  const breakpoints = await breakpointsOf(file);
  const data: RuleData = { file, line, selector, condition, declarations, breakpoints };

  return { ok: true as const, changed: [], data };
}

// Sets a property of a rule: where it stands, or from a width up.
export async function setRule(
  project: Project,
  { file, selector, condition }: RuleName,
  property: string,
  value: string,
  breakpoint?: string,
): Promise<Result> {
  if (breakpoint === undefined) {
    return editFile(project, file, (source) =>
      patchRule(file, source, selector, property, value, condition),
    );
  }

  const width = widthIn(breakpoint);
  if (width === undefined) return refuse(`"${breakpoint}" is not a width in px`);
  if (condition) {
    return refuse(`a breakpoint is for a rule outside any at-rule, not one in ${condition}`);
  }

  const from = await queryFrom(project, file, width);

  return editFile(project, file, (source) =>
    patchRuleFrom(file, source, selector, property, value, from),
  );
}

const ADDRESS = {
  at: `${AT}, whose class is one CSS module class`,
  file: "the stylesheet, or a Svelte, Vue or Astro component with style blocks, relative to the project root, when at is not given",
  selector: "the rule's whole selector, with file",
  condition:
    "the at-rules around the rule, outermost first, such as @media (width < 40rem), with file; when not given, a rule outside any",
};

export const ruleGet: Command = {
  name: "rule.get",
  does: "Reads a CSS rule, named by an element's CSS module class or by stylesheet and selector: its stylesheet, selector and declarations.",
  params: {},
  optional: ADDRESS,
  reads: true,

  async run(project, params) {
    const found = await addressed(project, params);
    if (!found.ok) return found;

    return dataOf(project, found);
  },
};

export const ruleSet: Command = {
  name: "rule.set",
  title: ({ property, value }) => setTitle(property, value),
  does: "Sets a property in a CSS rule, named by an element's CSS module class or by stylesheet and selector, adding it when the rule lacks it. An empty value removes it.",
  params: { property: "the property, for example padding", value: "the new value" },
  optional: { ...ADDRESS, breakpoint: BREAKPOINT },

  async run(project, params) {
    const property = need(params, "property");
    const value = need(params, "value");

    const found = await addressed(project, params);
    if (!found.ok) return found;

    return setRule(project, found, property, value, params.breakpoint);
  },
};

// The project's file a source map names, relative to the root: a stylesheet,
// or a component whose style blocks hold the rule.
function stylesheetOf(project: Project, file: string): { ok: true; file: string } | Refusal {
  const relative = path.relative(project.root, file).split(path.sep).join("/");

  if (relative.startsWith("..") || relative.includes("node_modules/")) {
    return refuse(`${file} is not a stylesheet of the project`);
  }

  const css = holdsCss(relative);
  return css.ok ? { ok: true, file: relative } : css;
}

function offsetsOf(text: string): number[] {
  const parsed: unknown = JSON.parse(text);
  if (!Array.isArray(parsed) || !parsed.every(Number.isInteger)) {
    throw new Error("offsets is a JSON array of whole numbers");
  }

  return parsed;
}

async function sourceOf(
  project: Project,
  css: string,
  offset: number,
  from: string | undefined,
  breakpointsOf: BreakpointsOf,
): Promise<Result> {
  const origin = originOf(css, offset, from);
  if (!origin.ok) return origin;

  const sheet = stylesheetOf(project, origin.file);
  if (!sheet.ok) return sheet;

  const { source } = await read(project, sheet.file);
  const found = selectorAt(sheet.file, source, origin.line, origin.column);
  if (!found.ok) return found;

  return dataOf(project, { ...found, file: sheet.file }, breakpointsOf);
}

// The rules of one stylesheet name few files, so each file's widths are read
// once for all of them.
function readOnce(project: Project): BreakpointsOf {
  const known = new Map<string, Promise<Breakpoint[]>>();

  return (file) => {
    const found = known.get(file) ?? ruleBreakpoints(project, file);
    known.set(file, found);

    return found;
  };
}

export const ruleFind: Command = {
  name: "rule.find",
  does: "Finds the source of rules the browser holds from one stylesheet, through the source map the dev server writes into it, and reads each as rule.get does. A rule with no source is refused in its place in the list.",
  params: {
    css: "the stylesheet's text as the page holds it, with its inline source map",
    offsets:
      "a JSON array with the offset in css, in UTF-16 units from 0, at which each rule's selector starts",
  },
  optional: {
    from: "the absolute path of the file the stylesheet was served from, which a relative source in its map is relative to",
  },
  reads: true,

  async run(project, params) {
    const css = need(params, "css");
    const offsets = offsetsOf(need(params, "offsets"));
    const breakpointsOf = readOnce(project);

    const data = await Promise.all(
      offsets.map((offset) =>
        sourceOf(project, css, offset, params.from, breakpointsOf).catch((error: Error) =>
          refuse(error.message),
        ),
      ),
    );

    return { ok: true, changed: [], data };
  },
};
