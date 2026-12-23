import type { Signature } from "../component.ts";
import { isNode, type Node } from "../estree.ts";
import { nameOf } from "../literal.ts";

const typeOf = (node: Node) =>
  isNode(node.typeAnnotation) ? (node.typeAnnotation.typeAnnotation as Node) : undefined;

const declaratorsOf = (statement: Node) => (statement.declarations ?? []) as Node[];

// `export let title: string` states one prop, as Svelte 4 does.
function memberFrom(declarator: Node): Node {
  const { id, init } = declarator as Node & { id: Node };

  return {
    ...declarator,
    type: "TSPropertySignature",
    key: id,
    optional: isNode(init),
    typeAnnotation: id.typeAnnotation,
  };
}

// The props of a Svelte component, from the program of its scripts.
export function svelteSignature(program: Node): Signature {
  const statements = program.body as Node[];
  const runes = statements
    .flatMap(declaratorsOf)
    .find((one) => isNode(one.init) && nameOf(one.init.callee) === "$props");
  if (runes) return { type: typeOf(runes.id as Node), pattern: runes.id as Node };

  const members = statements
    .filter((one) => one.type === "ExportNamedDeclaration" && isNode(one.declaration))
    .map((one) => one.declaration as Node)
    .filter((one) => one.kind === "let")
    .flatMap(declaratorsOf)
    .map(memberFrom);

  return { type: { ...program, type: "TSTypeLiteral", members } };
}
