import path from "node:path";
import type { Project } from "../project/project.ts";
import type { HeldRule, Result, RuleData } from "../protocol.ts";
import { holdsCss } from "../source/blocks.ts";
import { moduleClass } from "../source/modules.ts";
import { refuse, type Refusal } from "../source/refusal.ts";
import { originOf, patchRule, ruleOf, selectorAt } from "../source/rules.ts";
import { AT, need, type Command, type Params } from "./command.ts";
import { editFile, open, read } from "./file.ts";

type Addressed = { ok: true; file: string; selector: string; condition: string } | Refusal;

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

async function dataOf(project: Project, file: string, selector: string, condition: string) {
  const { source } = await read(project, file);
  const rule = ruleOf(file, source, selector, condition);
  if (!rule.ok) return rule;

  const { line, declarations } = rule;
  const data: RuleData = { file, line, selector, condition, declarations };

  return { ok: true as const, changed: [], data };
}

const ADDRESS = {
  at: `${AT}, whose class is one CSS module class`,
  file: "the stylesheet, or a Svelte or Vue component or HTML page with style blocks, relative to the project root, when at is not given",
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

    return dataOf(project, found.file, found.selector, found.condition);
  },
};

export const ruleSet: Command = {
  name: "rule.set",
  does: "Sets a property in a CSS rule, named by an element's CSS module class or by stylesheet and selector, adding it when the rule lacks it.",
  params: { property: "the property, for example padding", value: "the new value" },
  optional: ADDRESS,

  async run(project, params) {
    const property = need(params, "property");
    const value = need(params, "value");

    const found = await addressed(project, params);
    if (!found.ok) return found;

    return editFile(project, found.file, (source) =>
      patchRule(found.file, source, found.selector, property, value, found.condition),
    );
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

function heldRulesOf(text: string): HeldRule[] {
  const parsed: unknown = JSON.parse(text);
  if (!Array.isArray(parsed)) throw new Error("rules is a JSON array of { index, selector }");

  return parsed.map((entry) => {
    const { index, selector } = (entry ?? {}) as Partial<Record<keyof HeldRule, unknown>>;
    if (typeof index !== "string" || typeof selector !== "string") {
      throw new Error("each rule is { index, selector }");
    }

    return { index, selector };
  });
}

async function sourceOf(
  project: Project,
  css: string,
  { index, selector }: HeldRule,
  from?: string,
): Promise<Result> {
  if (!/^\d+(\.\d+)*$/.test(index)) return refuse(`${index} is not an index`);

  const origin = originOf(css, index.split(".").map(Number), selector, from);
  if (!origin.ok) return origin;

  const sheet = stylesheetOf(project, origin.file);
  if (!sheet.ok) return sheet;

  const { source } = await read(project, sheet.file);
  const found = selectorAt(sheet.file, source, origin.line, origin.column);
  if (!found.ok) return found;

  return dataOf(project, sheet.file, found.selector, found.condition);
}

export const ruleFind: Command = {
  name: "rule.find",
  does: "Finds the source of rules the browser holds from one stylesheet, through the source map the dev server writes into it, and reads each as rule.get does. A rule with no source is refused in its place in the list.",
  params: {
    css: "the stylesheet's text as the page holds it, with its inline source map",
    rules:
      "a JSON array of { index, selector }: the rule's index among the stylesheet's top-level rules, as cssRules counts them, and its selector as the browser states it; for a rule in a group such as @media, the index is the group's, a dot and the rule's among the group's rules, as 3.0",
  },
  optional: {
    from: "the absolute path of the file the stylesheet was served from, which a relative source in its map is relative to",
  },
  reads: true,

  async run(project, params) {
    const css = need(params, "css");
    const rules = heldRulesOf(need(params, "rules"));

    const data = await Promise.all(
      rules.map((rule) =>
        sourceOf(project, css, rule, params.from).catch((error: Error) => refuse(error.message)),
      ),
    );

    return { ok: true, changed: [], data };
  },
};
