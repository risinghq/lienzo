// Runs the project's modules in this page.
import path from "path-browserify";
import * as react from "react";
import * as runtime from "react/jsx-runtime";
import type { Build } from "../server/build.ts";

type Exports = Record<string, unknown>;
type Component = (props: object) => unknown;

const PACKAGES: Record<string, unknown> = { react, "react/jsx-runtime": runtime };

const newest = new Map<string, Component>();
const standing = new Map<string, Component>();

const isComponent = (name: string, value: unknown): value is Component =>
  typeof value === "function" && /^[A-Z]/.test(name);

// One function for a component through all its edits, so that React keeps the
// nodes it drew and changes only what differs. A project's own dev server does
// this with React's refresh.
function steady(id: string, component: Component): Component {
  newest.set(id, component);

  const held = standing.get(id);
  if (held) return held;

  const made = (props: object) => newest.get(id)!(props);
  Object.defineProperty(made, "name", { value: component.name });
  standing.set(id, made);

  return made;
}

export function modulesOf({ code, pictures }: Build) {
  const loaded = new Map<string, Exports>();

  function load(file: string): Exports {
    const held = loaded.get(file);
    if (held) return held;

    const exports: Exports = {};
    loaded.set(file, exports);
    new Function("require", "exports", code.get(file)!)(requireFrom(file), exports);

    for (const [name, value] of Object.entries(exports)) {
      if (isComponent(name, value)) exports[name] = steady(`${file}#${name}`, value);
    }

    return exports;
  }

  const requireFrom = (from: string) => (specifier: string) => {
    if (specifier in PACKAGES) return PACKAGES[specifier];

    const file = path.join(path.dirname(from), specifier);
    const picture = pictures.get(file);

    return picture === undefined ? load(file) : { __esModule: true, default: picture };
  };

  return { load };
}
