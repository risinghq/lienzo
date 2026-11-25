import type { Project } from "../project/project.ts";
import type { RuleData } from "../protocol.ts";
import { moduleClass } from "../source/modules.ts";
import { patchRule, ruleOf } from "../source/rules.ts";
import { AT, need, type Command } from "./command.ts";
import { editFile, open, read } from "./file.ts";

async function located(project: Project, at: string) {
  const { location, source } = await open(project, at);

  return moduleClass(source, location, project.classAttribute);
}

export const ruleGet: Command = {
  name: "rule.get",
  does: "Reads the CSS module rule an element's class names: its stylesheet, selector and declarations.",
  params: { at: AT },

  async run(project, params) {
    const found = await located(project, need(params, "at"));
    if (!found.ok) return found;

    const { source } = await read(project, found.file);
    const rule = ruleOf(found.file, source, found.selector);
    if (!rule.ok) return rule;

    const data: RuleData = {
      file: found.file,
      selector: found.selector,
      declarations: rule.declarations,
    };

    return { ok: true, changed: [], data };
  },
};

export const ruleSet: Command = {
  name: "rule.set",
  does: "Sets a property in the CSS module rule an element's class names, adding it when the rule lacks it.",
  params: { at: AT, property: "the property, for example padding", value: "the new value" },

  async run(project, params) {
    const property = need(params, "property");
    const value = need(params, "value");

    const found = await located(project, need(params, "at"));
    if (!found.ok) return found;

    return editFile(project, found.file, (source) =>
      patchRule(found.file, source, found.selector, property, value),
    );
  },
};
