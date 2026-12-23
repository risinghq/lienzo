// A script of a single-file component: the offsets of its text, and whether the
// names it imports are components in the template.
export type Script = { start: number; end: number; lang?: string; registers: boolean };

// A file that is one component, as `.vue` files are.
export type Single = {
  scripts: Script[];

  // Whether the component shows what its tag holds.
  text: boolean;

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
