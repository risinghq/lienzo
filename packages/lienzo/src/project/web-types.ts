import path from "node:path";
import { folderOf } from "./installed.ts";
import { manifestOf, needsOf } from "./project.ts";

// An attribute a package gives a meaning on any element, and the values it
// takes.
export type Added = { package: string; name: string; does: string; values: string[] };

// The part lienzo reads of the file a package names as `web-types`, which tells
// an editor what the package adds to HTML.
type WebTypes = {
  contributions?: {
    html?: {
      attributes?: { name?: string; description?: string; values?: { name?: string }[] }[];
    };
  };
};

async function addedBy(name: string, root: string): Promise<Added[]> {
  const folder = folderOf(name, root);
  const file = folder && (await manifestOf(folder))["web-types"];
  if (!folder || typeof file !== "string") return [];

  const held = Bun.file(path.join(folder, file));
  const types: WebTypes = await held.json().catch(() => ({}));

  return (types.contributions?.html?.attributes ?? []).flatMap((attribute) => {
    const values = attribute.values?.flatMap((value) => value.name ?? []) ?? [];

    return attribute.name && values.length > 0
      ? [{ package: name, name: attribute.name, does: attribute.description ?? "", values }]
      : [];
  });
}

// The attributes that the packages of a project add to every element.
export async function addedAttributes(root: string): Promise<Added[]> {
  const needs = Object.keys(needsOf(await manifestOf(root))).sort();

  return (await Promise.all(needs.map((name) => addedBy(name, root)))).flat();
}
