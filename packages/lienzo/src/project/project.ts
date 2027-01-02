import path from "node:path";
import { languageOf, type ClassAttribute } from "../source/language.ts";
import type { Call, Served } from "./call.ts";
import { identity, type Identity } from "./identity.ts";
import { shelfIn, shelfOf } from "./shelf.ts";

export type { Call, Served, Session } from "./call.ts";
export type { About, Actor, Change, Worked } from "./change.ts";

// What the files of a project say of it, the same for every call.
export type Facts = {
  root: string;
  name: string;
  classAttribute: ClassAttribute;

  // Whether class names are Tailwind utilities, which override each other.
  tailwind: boolean;

  // The keys that the elements of its files keep through edits.
  identity: Identity;

  // The path the site is served under, ending in "/". Absent where the dev
  // server does not say it, as under Next, and outside one.
  base?: string;
};

// What a command gets: the project, who calls, and the dev server if one runs.
export type Project = Facts & Call & Partial<Served>;

// What lienzo reads of a package.json.
export type Manifest = {
  name?: unknown;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  exports?: unknown;

  // The file that describes to an editor what the package adds to HTML.
  "web-types"?: unknown;
};

export async function manifestOf(root: string): Promise<Manifest> {
  const file = Bun.file(path.join(root, "package.json"));

  return (await file.exists()) ? ((await file.json()) as Manifest) : {};
}

export function needsOf(manifest: Manifest): Record<string, string> {
  return { ...manifest.dependencies, ...manifest.devDependencies };
}

// A workspace declares shared tools in a manifest above the project.
export async function declaredAbove(root: string, dependency: string): Promise<boolean> {
  if (dependency in needsOf(await manifestOf(root))) return true;

  const parent = path.dirname(root);

  return parent === root ? false : declaredAbove(parent, dependency);
}

export async function loadProject(root: string, attribute?: ClassAttribute): Promise<Facts> {
  const absolute = path.resolve(root);
  const manifest = await manifestOf(absolute);
  const needs = needsOf(manifest);

  return {
    root: absolute,
    name: typeof manifest.name === "string" ? manifest.name : path.basename(absolute),
    // The attribute of JSX, since the other languages fix their own: Solid and
    // Vue write `class`, React writes `className`.
    classAttribute:
      attribute ??
      ("solid-js" in needs || "vue" in needs || "nuxt" in needs ? "class" : "className"),
    tailwind: await declaredAbove(absolute, "tailwindcss"),
    identity: identityOf(absolute),
  };
}

const identityOf = (root: string) => identity(shelfIn(shelfOf(root)), languageOf);

// A project as text, for the process that serves its pages. The identity is
// functions, so that process makes its own over the same records.
export const packed = (facts: Facts) => JSON.stringify({ ...facts, identity: undefined });

export function unpacked(text: string): Facts {
  const facts = JSON.parse(text) as Omit<Facts, "identity">;

  return { ...facts, identity: identityOf(facts.root) };
}
