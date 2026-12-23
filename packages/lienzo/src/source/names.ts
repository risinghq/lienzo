import { isNode, type Node } from "./estree.ts";

// Keys that name a member or a property, and are no variable.
function isLabel(parent: Node, key: string): boolean {
  if (parent.computed) return false;
  if (parent.type === "MemberExpression") return key === "property";

  return parent.type === "Property" && key === "key";
}

// Every variable the nodes name, read or bound. `skips` leaves out what is
// under a node.
export function namesIn(nodes: Node[], skips: (node: Node) => boolean = () => false): Set<string> {
  const names = new Set<string>();

  function visit(node: Node) {
    if (skips(node)) return;

    if (node.type === "Identifier") names.add(node.name as string);
    if (node.type === "ThisExpression" || node.type === "ClassDeclaration") names.add("this");
    // `<Card>` and `<Menu.Item>` read a variable; `<div>` does not.
    if (node.type === "JSXOpeningElement" || node.type === "JSXMemberExpression") {
      const tag = (node.type === "JSXOpeningElement" ? node.name : node.object) as Node;
      const name = tag.name as string;
      const isMember = node.type === "JSXMemberExpression";
      if (tag.type === "JSXIdentifier" && (isMember || !/^[a-z]/.test(name))) names.add(name);
    }

    for (const [key, value] of Object.entries(node)) {
      if (isLabel(node, key)) continue;
      for (const each of Array.isArray(value) ? value : [value]) if (isNode(each)) visit(each);
    }
  }

  for (const node of nodes) visit(node);

  return names;
}

const STRING = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g;
const NAME = /(?<![\w$])(?<!(?<!\.\.)\.)[A-Za-z_$][\w$]*/g;

// The same from an expression's text. It also takes the keys of an object and
// the words of the language.
export function namesInText(text: string): string[] {
  return text.replace(STRING, "").match(NAME) ?? [];
}
