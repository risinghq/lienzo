import type { Signature } from "../component.ts";
import { isNode, walk, type Node } from "../estree.ts";
import { entryOf, nameOf } from "../literal.ts";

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
