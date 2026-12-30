import { addedAttributes } from "../project/web-types.ts";
import type { AddedPropData } from "../protocol.ts";
import { elementAt, type Attribute } from "../source/language.ts";
import { patchProp } from "../source/prop.ts";
import { AT, need, setTitle, type Command } from "./command.ts";
import { edit, open } from "./file.ts";

// An attribute with no value, such as `<p data-enter>`, states an empty one.
function statedBy(attribute: Attribute | undefined): Pick<AddedPropData, "state" | "value"> {
  if (!attribute) return { state: "absent", value: null };
  const value = attribute.value ? attribute.value.literal : "";

  return value === undefined ? { state: "computed", value: null } : { state: "stated", value };
}

export const propList: Command = {
  name: "prop.list",
  does: "Lists the attributes that installed packages add to any element, such as the entrance it plays, with the values each takes and the one the element states. A package names them in the web-types file of its manifest.",
  params: { at: AT },
  reads: true,

  async run(project, params) {
    const { location, source } = await open(project, need(params, "at"));
    const found = elementAt(source, location);
    if (!found.ok) return found;

    const added = await addedAttributes(project.root);
    const data = added.map(({ package: from, name, does, values }): AddedPropData => ({
      package: from,
      name,
      does,
      kind: values,
      fallback: null,
      ...statedBy(found.element.attributes.find((one) => one.name === name)),
    }));

    return { ok: true, changed: [], data };
  },
};

export const propSet: Command = {
  name: "prop.set",
  title: ({ name, value }) => setTitle(name, value),
  does: "Sets an attribute of an element, such as href or aria-label, to a string, or takes it out when value is left out. Refuses an attribute the source computes.",
  params: { at: AT, name: "the attribute name" },
  optional: { value: "the new value, a plain string" },

  run(project, params) {
    const name = need(params, "name");
    const { value } = params;

    return edit(project, need(params, "at"), (source, location) =>
      patchProp(source, location, name, value),
    );
  },
};
