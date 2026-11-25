import path from "node:path";
import type { Project } from "../project/project.ts";
import type { RuleData } from "../protocol.ts";
import { moduleClass } from "../source/modules.ts";
import { refuse, type Refusal } from "../source/refusal.ts";
import { originOf, patchRule, ruleOf, selectorAt } from "../source/rules.ts";
import { AT, need, type Command, type Params } from "./command.ts";
import { editFile, open, read } from "./file.ts";

type Addressed = { ok: true; file: string; selector: string } | Refusal;

// The rule a command names: by an element whose class is one CSS module class,
// or by its stylesheet and selector.
async function addressed(project: Project, params: Params): Promise<Addressed> {
  if (params.at !== undefined) {
    const { location, source } = await open(project, params.at);

    return moduleClass(source, location, project.classAttribute);
  }

  if (params.file === undefined || params.selector === undefined) {
    return refuse("name the rule with at, or with file and selector");
  }

  return { ok: true, file: params.file, selector: params.selector };
}

async function dataOf(project: Project, file: string, selector: string) {
  const { source } = await read(project, file);
  const rule = ruleOf(file, source, selector);
  if (!rule.ok) return rule;

  const data: RuleData = { file, selector, declarations: rule.declarations };

  return { ok: true as const, changed: [], data };
}

const ADDRESS = {
  at: `${AT}, whose class is one CSS module class`,
  file: "the stylesheet, relative to the project root, when at is not given",
  selector: "the rule's whole selector, with file",
};

export const ruleGet: Command = {
  name: "rule.get",
  does: "Reads a CSS rule, named by an element's CSS module class or by stylesheet and selector: its stylesheet, selector and declarations.",
  params: {},
  optional: ADDRESS,

  async run(project, params) {
    const found = await addressed(project, params);
    if (!found.ok) return found;

    return dataOf(project, found.file, found.selector);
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
      patchRule(found.file, source, found.selector, property, value),
    );
  },
};

// The project's stylesheet a source map names, relative to the root. Another
// language's file, such as Sass or a Svelte component, is not edited as CSS.
function stylesheetOf(project: Project, file: string): { ok: true; file: string } | Refusal {
  const relative = path.relative(project.root, file).split(path.sep).join("/");

  if (relative.startsWith("..") || relative.includes("node_modules/")) {
    return refuse(`${file} is not a stylesheet of the project`);
  }
  if (path.extname(relative) !== ".css") return refuse(`${relative} is not a .css file`);

  return { ok: true, file: relative };
}

export const ruleFind: Command = {
  name: "rule.find",
  does: "Finds the source of a rule the browser holds, through the source map the dev server writes into the stylesheet, and reads it as rule.get does.",
  params: {
    css: "the stylesheet's text as the page holds it, with its inline source map",
    index: "the rule's index among the stylesheet's top-level rules, as cssRules counts them",
    selector: "the rule's selector as the browser states it",
  },

  async run(project, params) {
    const index = Number(need(params, "index"));
    if (!Number.isInteger(index) || index < 0) return refuse(`${params.index} is not an index`);

    const origin = originOf(need(params, "css"), index, need(params, "selector"));
    if (!origin.ok) return origin;

    const sheet = stylesheetOf(project, origin.file);
    if (!sheet.ok) return sheet;

    const { source } = await read(project, sheet.file);
    const found = selectorAt(sheet.file, source, origin.line, origin.column);
    if (!found.ok) return found;

    return dataOf(project, sheet.file, found.selector);
  },
};
