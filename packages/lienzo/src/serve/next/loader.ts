import path from "node:path";
import { jsx } from "../../source/jsx/jsx.ts";
import { stamp } from "../../source/stamp.ts";

// The webpack loader that stamps a Next project's JSX, as lienzo's Vite
// plugin does. Turbopack runs it in a Node process of its own, so it imports
// nothing that needs Bun.

// `usages` marks the components too.
export type Options = { root: string; usages: boolean };

type Context = {
  resourcePath: string;
  getOptions(): Options;
  callback(error: Error | null, code: string, map?: object): void;
  emitWarning(warning: Error): void;
};

export default function lienzo(this: Context, source: string): string | undefined {
  const { root, usages } = this.getOptions();
  const relative = path.relative(root, this.resourcePath).split(path.sep).join("/");
  if (relative.startsWith("..") || relative.includes("node_modules/")) return source;

  // A file lienzo cannot read goes to Next as it is, and Next reports the
  // error at its own line.
  try {
    const stamped = stamp(jsx, relative, source, { usages: usages ? "react" : undefined });
    if (!stamped) return source;

    this.callback(null, stamped.code, stamped.map);
    return undefined;
  } catch (error) {
    this.emitWarning(new Error(`left unmarked: ${error instanceof Error ? error.message : error}`));
    return source;
  }
}
