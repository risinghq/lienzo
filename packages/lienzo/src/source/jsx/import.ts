import { isNode, type Node } from "../estree.ts";
import { nameOf } from "../literal.ts";

// An import to add: `exported` is the name the module exports it under, or
// "default", and `name` the one the file calls it.
export type Import = { from: string; exported: string; name: string };

const listOf = (value: unknown) => (Array.isArray(value) ? value.filter(isNode) : []);

const isImport = (statement: Node) => statement.type === "ImportDeclaration";

function written({ from, exported, name }: Import, quote: string, end: string): string {
  const named = exported === name ? name : `${exported} as ${name}`;
  const clause = exported === "default" ? name : `{ ${named} }`;

  return `import ${clause} from ${quote}${from}${quote}${end}`;
}

// The last name in braces that a statement imports from the module, after
// which one more goes.
function lastNameFrom(statement: Node, from: string): Node | undefined {
  if (!isNode(statement.source) || statement.source.value !== from) return undefined;
  if (statement.importKind === "type") return undefined;

  return listOf(statement.specifiers).findLast(({ type }) => type === "ImportSpecifier");
}

// What to write in a file to import a component, and where. It joins a
// statement that imports from the same module, or else follows the last import
// and is written the way that one is.
export function importEdit(source: string, program: Node, wanted: Import) {
  const imports = listOf(program.body).filter(isImport);

  if (wanted.exported !== "default") {
    const { exported, name, from } = wanted;
    const beside = imports.flatMap((statement) => lastNameFrom(statement, from) ?? [])[0];
    const named = exported === name ? name : `${exported} as ${name}`;
    if (beside) {
      const line = source.slice(source.lastIndexOf("\n", beside.start) + 1, beside.start);
      const gap = /^[ \t]+$/.test(line) ? `\n${line}` : " ";
      return { at: beside.end, text: `,${gap}${named}` };
    }
  }

  const last = imports.at(-1);
  if (last) {
    const text = source.slice(last.start, last.end);
    const end = text.endsWith(";") ? ";" : "";
    return { at: last.end, text: `\n${written(wanted, text.includes("'") ? "'" : '"', end)}` };
  }

  // `"use client"` stays the first statement.
  const directive = listOf(program.body).findLast((statement) => "directive" in statement);
  const line = written(wanted, '"', ";");

  return directive ? { at: directive.end, text: `\n\n${line}` } : { at: 0, text: `${line}\n\n` };
}

// Every name the file imports or uses the module for, with where it is from.
export function importedNames(program: Node) {
  return listOf(program.body)
    .filter((statement) => isImport(statement) && statement.importKind !== "type")
    .flatMap((statement) =>
      listOf(statement.specifiers).flatMap((specifier) => {
        const name = nameOf(specifier.local);
        const from = (statement.source as Node).value as string;
        if (!name || specifier.importKind === "type") return [];
        if (specifier.type === "ImportDefaultSpecifier")
          return [{ from, exported: "default", name }];
        if (specifier.type !== "ImportSpecifier") return [];

        return [{ from, exported: nameOf(specifier.imported) ?? name, name }];
      }),
    );
}
