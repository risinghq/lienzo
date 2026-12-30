import path from "node:path";
import { idsIn } from "../../project/address.ts";
import { identity, type Identity } from "../../project/identity.ts";
import { shelfIn } from "../../project/shelf.ts";
import { held } from "../../source/held.ts";
import { jsx } from "../../source/jsx/jsx.ts";
import type { Language } from "../../source/language.ts";
import { stamp } from "../../source/stamp.ts";

// The webpack loader that marks a Next project's JSX with ids, as lienzo's Vite
// plugin does. Turbopack runs it in several Node processes of its own, so it
// imports nothing that needs Bun, and no parser but the one of JSX. It reads the ids from the records on disk: a command
// writes there what an edit did before it writes the file.

// `usages` marks the components too. `elements` is the folder of the records,
// and `epoch` their name, which is here only so that Next's cache of marked
// code ends with them.
export type Options = { root: string; usages: boolean; elements: string; epoch: string };

type Context = {
  resourcePath: string;
  getOptions(): Options;
  callback(error: Error | null, code: string, map?: object): void;
  emitWarning(warning: Error): void;
};

// The ids and the stamp each ask for the elements of the same text.
const language: Language = { ...jsx, elements: held(jsx.elements) };

const known = new Map<string, Identity>();

function identityIn(folder: string): Identity {
  const opened = known.get(folder) ?? identity(shelfIn(folder), () => ({ ok: true, language }));
  known.set(folder, opened);

  return opened;
}

export default function lienzo(this: Context, source: string): string | undefined {
  const { root, usages, elements } = this.getOptions();
  const relative = path.relative(root, this.resourcePath).split(path.sep).join("/");
  if (relative.startsWith("..") || relative.includes("node_modules/")) return source;

  // A file lienzo cannot read goes to Next as it is, and Next reports the
  // error at its own line.
  try {
    const stamped = stamp(language, relative, source, {
      usages: usages ? "react" : undefined,
      address: idsIn({ identity: identityIn(elements) }, relative, source),
    });
    if (!stamped) return source;

    this.callback(null, stamped.code, stamped.map);
    return undefined;
  } catch (error) {
    this.emitWarning(new Error(`left unmarked: ${error instanceof Error ? error.message : error}`));
    return source;
  }
}
