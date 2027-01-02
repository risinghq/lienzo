import { isNode, walk, type Node } from "../estree.ts";
import { entryOf, literalOf, nameOf } from "../literal.ts";
import type { Signature } from "../signature.ts";

const argumentsOf = (call: Node) => (call.arguments as Node[]).filter(isNode);

function callsOf(program: Node, name: string): Node[] {
  const found: Node[] = [];
  walk(program, (node) => {
    if (node.type === "CallExpression" && nameOf(node.callee) === name) found.push(node);
  });

  return found;
}

// `export default { props }`, bare or in `defineComponent`.
function optionsOf(program: Node): Node | undefined {
  const statement = (program.body as Node[]).find((one) => one.type === "ExportDefaultDeclaration");
  const value = statement?.declaration as Node | undefined;

  return value?.type === "CallExpression" ? argumentsOf(value)[0] : value;
}

const listOf = (value: unknown) => (Array.isArray(value) ? value.filter(isNode) : []);

const keysOf = (object: Node | undefined) =>
  listOf(object?.properties).flatMap((property) => nameOf(property.key) ?? []);

// The members of a type literal, or of the type of that name in the program.
function membersOf(program: Node, type: Node | undefined): Node[] {
  if (type?.type === "TSTypeLiteral") return listOf(type.members);

  const name = nameOf(type?.typeName);
  const statement = listOf(program.body).find((one) => name && nameOf(one.id) === name);
  if (isNode(statement?.typeAnnotation)) return membersOf(program, statement.typeAnnotation);

  return isNode(statement?.body) ? listOf(statement.body.body) : [];
}

// The objects that `data() { return {} }` and `setup() { return {} }` give.
function returnedBy(method: Node | undefined): Node[] {
  const found: Node[] = [];
  if (method) {
    walk(method, (node) => {
      if (node.type === "ReturnStatement" && isNode(node.argument)) found.push(node.argument);
    });
  }

  return found;
}

// The names a template reads from the component and no statement declares: the
// props, and what the options hold.
export function vueGives(program: Node): string[] {
  const { type, stated } = vueSignature(program);
  const options = optionsOf(program);
  const objects = [
    stated,
    entryOf(options, "computed"),
    entryOf(options, "methods"),
    ...returnedBy(entryOf(options, "data")),
    ...returnedBy(entryOf(options, "setup")),
  ];
  const listed = listOf(stated?.elements).flatMap((one) => String(literalOf(one) ?? ""));

  return [
    ...membersOf(program, type).flatMap((member) => nameOf(member.key) ?? []),
    ...objects.flatMap(keysOf),
    ...listed,
  ];
}

// The props of a Vue component, from the program of its scripts.
export function vueSignature(program: Node): Signature {
  const [call] = callsOf(program, "defineProps");
  if (!call) return { stated: entryOf(optionsOf(program), "props") };

  let pattern: Node | undefined;
  walk(program, (node) => {
    if (node.type === "VariableDeclarator" && node.init === call) pattern = node.id as Node;
  });
  const params = isNode(call.typeArguments) ? (call.typeArguments.params as Node[]) : [];
  const defaults = callsOf(program, "withDefaults")[0];

  return {
    type: params[0],
    pattern,
    stated: argumentsOf(call)[0],
    defaults: defaults && argumentsOf(defaults)[1],
  };
}
