import { exported, isComponent, PASCAL, pascal, type Exported, type Module } from "./component.ts";
import { isNode, type Node } from "./estree.ts";
import { nameOf } from "./literal.ts";
import { declaredBy } from "./scope.ts";

const listOf = (value: unknown) => (Array.isArray(value) ? value.filter(isNode) : []);

// Files that re-export each other in a ring end here.
const MAX_HOPS = 8;

async function namesFrom(module: Module, statement: Node, hops: number): Promise<string[]> {
  if (statement.type === "ExportDefaultDeclaration") return ["default"];
  if (statement.type === "ExportNamedDeclaration") {
    const passed = listOf(statement.specifiers).flatMap((one) => nameOf(one.exported) ?? []);

    return isNode(statement.declaration) ? [...passed, ...declaredBy(statement)] : passed;
  }
  if (statement.type !== "ExportAllDeclaration" || statement.exported) return [];

  const next = await module.open((statement.source as Node).value as string);
  const names = next ? await exportsOf(next, hops + 1) : [];

  return names.filter((name) => name !== "default");
}

// The names a module exports, its own and those it passes on.
async function exportsOf(module: Module, hops = 0): Promise<string[]> {
  if (module.single) return ["default"];
  if (hops > MAX_HOPS) return [];

  const statements = listOf(module.program.body);
  const names = await Promise.all(statements.map((one) => namesFrom(module, one, hops)));

  return [...new Set(names.flat())];
}

export type Offered = Exported & { module: Module };

// A module with more names than this is a set of icons, not parts to choose from.
const MAX_NAMES = 400;

// The components a module lets others import. The `module` of each is the one
// that declares it.
export async function offeredBy(module: Module): Promise<Offered[]> {
  const names = await exportsOf(module);
  if (names.length > MAX_NAMES) return [];

  const offered = names.map(async (name): Promise<Offered[]> => {
    if (name !== "default" && !PASCAL.test(name)) return [];
    const found = await exported(module, name);
    if (!found || !(found.module.single || isComponent(found.node))) return [];

    const own = nameOf(found.node.id);
    const called = own && PASCAL.test(own) ? own : pascal(found.module.file);

    return [{ ...found, name: name === "default" ? called : name, exported: name }];
  });

  return (await Promise.all(offered)).flat();
}
