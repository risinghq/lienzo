import { childAt } from "./structure.ts";
import type { Location } from "./location.ts";
import { refuse, type Refusal } from "./refusal.ts";

export type Extracted = { ok: true; source: string; component: string };

const JSX_FILE = /\.[jt]sx$/;
const IMPORT = /^import\s[^;]*?["'][^"']+["'];?[ \t]*$/gm;

function lastImportEnd(source: string): number {
  let end = 0;
  for (const found of source.matchAll(IMPORT)) end = found.index + found[0].length;

  return end;
}

function indentOf(source: string, offset: number): string {
  const start = source.lastIndexOf("\n", offset - 1) + 1;
  const lead = source.slice(start, offset);

  return /^[ \t]*$/.test(lead) ? lead : "";
}

function dedent(text: string, indent: string): string {
  return text
    .split("\n")
    .map((line, index) => (index > 0 && line.startsWith(indent) ? line.slice(indent.length) : line))
    .join("\n");
}

// Moves the element at `at` into a component named `name` that the file
// imports from `./name`. An element with `{...}` in it may use values of the
// file, which the new component cannot see, so it refuses.
export function extractElement(
  file: string,
  source: string,
  at: Location,
  name: string,
): Extracted | Refusal {
  if (!JSX_FILE.test(file)) return refuse(`${file} is not a JSX file`);
  if (!/^[A-Z][A-Za-z0-9]*$/.test(name)) return refuse(`"${name}" is not a component name`);
  if (new RegExp(`\\b${name}\\b`).test(source))
    return refuse(`${file} already uses the name ${name}`);

  const found = childAt(source, at);
  if (!found.ok) return found;

  const { element } = found;
  const text = source.slice(element.start, element.end);
  if (text.includes("{")) {
    return refuse(`<${element.name}> holds expressions in {}, which may use values of ${file}`);
  }

  const body = dedent(text, indentOf(source, element.start))
    .split("\n")
    .map((line) => (line === "" ? line : `    ${line}`))
    .join("\n");
  const component = `export function ${name}() {\n  return (\n${body}\n  );\n}\n`;

  const swapped = `${source.slice(0, element.start)}<${name} />${source.slice(element.end)}`;
  const end = lastImportEnd(swapped);
  const semicolon = swapped.slice(0, end).endsWith(";") || end === 0 ? ";" : "";
  const line = `import { ${name} } from "./${name}"${semicolon}`;
  const code =
    end === 0 ? `${line}\n\n${swapped}` : `${swapped.slice(0, end)}\n${line}${swapped.slice(end)}`;

  return { ok: true, source: code, component };
}
