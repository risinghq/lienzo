import path from "node:path";
import type { ClassAttribute } from "./patch.ts";

// An edit a command made, kept so it can be undone.
export type Change = { file: string; before: string; after: string };

export type Project = {
  root: string;
  name: string;
  classAttribute: ClassAttribute;
  // Called with each file a command writes.
  record?: (change: Change) => void;
};

// Solid writes `class`; React writes `className`.
export async function loadProject(root: string, attribute?: ClassAttribute): Promise<Project> {
  const absolute = path.resolve(root);
  const manifest = Bun.file(path.join(absolute, "package.json"));
  const read = (await manifest.exists())
    ? ((await manifest.json()) as Record<string, unknown>)
    : {};
  const needs = { ...(read.dependencies as object), ...(read.devDependencies as object) };
  return {
    root: absolute,
    name: typeof read.name === "string" ? read.name : path.basename(absolute),
    classAttribute: attribute ?? ("solid-js" in needs ? "class" : "className"),
  };
}
