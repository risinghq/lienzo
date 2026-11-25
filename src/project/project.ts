import path from "node:path";
import type { ClassAttribute } from "../source/patch.ts";

// An edit a command made, kept so it can be undone.
export type Change = { file: string; before: string; after: string };

export type Project = {
  root: string;
  name: string;
  classAttribute: ClassAttribute;

  // Called with each file a command writes.
  record?: (change: Change) => void;
};

type Manifest = {
  name?: unknown;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

async function manifestOf(root: string): Promise<Manifest> {
  const file = Bun.file(path.join(root, "package.json"));

  return (await file.exists()) ? ((await file.json()) as Manifest) : {};
}

export async function loadProject(root: string, attribute?: ClassAttribute): Promise<Project> {
  const absolute = path.resolve(root);
  const manifest = await manifestOf(absolute);
  const needs = { ...manifest.dependencies, ...manifest.devDependencies };

  return {
    root: absolute,
    name: typeof manifest.name === "string" ? manifest.name : path.basename(absolute),
    // Solid writes `class`; React writes `className`.
    classAttribute: attribute ?? ("solid-js" in needs ? "class" : "className"),
  };
}
