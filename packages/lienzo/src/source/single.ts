import type { Node } from "./estree.ts";
import type { Signature } from "./signature.ts";

// A script of a single-file component: the offsets of its text, and whether the
// names it imports are components in the template.
export type Script = { start: number; end: number; lang?: string; registers: boolean };

// A file that is one component, as `.vue` and `.svelte` files are.
export type Single = {
  scripts: Script[];

  // Its props, from the program of its scripts.
  signature(program: Node): Signature;

  // The names the template reads that no statement of the scripts declares, as
  // Vue's are of the props.
  gives?(program: Node): string[];

  // The program of its scripts, where the language's own parser reads them.
  program?: Node;

  // Whether the component shows what its tag holds.
  text: boolean;

  // The prop that holds it, for a framework that has one.
  body?: string;

  // The components its template names.
  tags: string[];
};

// The file with all but its scripts as spaces, so a parser reads the scripts as
// one module and every offset stays that of the file.
export function onlyScripts(source: string, scripts: Script[]): string {
  const blank = (text: string) => text.replace(/[^\n]/g, " ");
  let code = "";

  for (const { start, end } of scripts.toSorted((a, b) => a.start - b.start)) {
    code += blank(source.slice(code.length, start)) + source.slice(start, end);
  }

  return code + blank(source.slice(code.length));
}
