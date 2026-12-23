import { createRequire } from "node:module";
import path from "node:path";
import type { Plugin } from "vite";
import { PROPS_USAGE, USAGE } from "../protocol.ts";

const RUNTIME = "react/jsx-dev-runtime";
const OURS = "\0lienzo:jsx-dev-runtime";

// The project's JSX runtime, which also keeps the mark a tag carries beside the
// props React made of it. React 18 copies them without their symbols.
const CODE = `
import * as runtime from "${RUNTIME}";

const usage = Symbol.for("${USAGE}");
const marks = (globalThis[Symbol.for("${PROPS_USAGE}")] ??= new WeakMap());

export const Fragment = runtime.Fragment;

export function jsxDEV(type, props, ...rest) {
  const element = runtime.jsxDEV(type, props, ...rest);
  const mark = props?.[usage];
  if (mark) marks.set(element.props, mark);

  return element;
}
`;

function copiesProps(root: string): boolean {
  try {
    const { version } = createRequire(path.join(root, "package.json"))("react/package.json") as {
      version: string;
    };

    return Number.parseInt(version) < 19;
  } catch {
    return false;
  }
}

export function react18(): Plugin {
  let isNeeded = false;

  return {
    name: "lienzo:react-18",
    apply: "serve",
    enforce: "pre",

    configResolved({ root }) {
      isNeeded = copiesProps(root);
    },

    resolveId(id, importer) {
      if (!isNeeded || id !== RUNTIME || importer === OURS) return undefined;
      if (importer?.includes("/node_modules/")) return undefined;

      return this.environment.config.consumer === "client" ? OURS : undefined;
    },

    load: (id) => (id === OURS ? CODE : undefined),
  };
}
