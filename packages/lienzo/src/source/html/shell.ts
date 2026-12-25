import { defaultTreeAdapter, parse, type DefaultTreeAdapterTypes } from "parse5";
import { isBlank } from "../pieces.ts";
import { VOID } from "../tag.ts";

type Child = DefaultTreeAdapterTypes.ChildNode;
type Parent = DefaultTreeAdapterTypes.ParentNode;

const { isElementNode, isTextNode } = defaultTreeAdapter;

const UNDRAWN = new Set(["script", "style", "noscript", "template"]);

const isDrawn = (node: Child) =>
  (isElementNode(node) && !UNDRAWN.has(node.tagName)) || (isTextNode(node) && !isBlank(node.value));

const isMount = (node: Child) =>
  isElementNode(node) &&
  !VOID.has(node.tagName) &&
  node.childNodes.length === 0 &&
  node.attrs.some(({ name }) => name === "id");

const childNamed = (parent: Parent, name: string) =>
  parent.childNodes.filter(isElementNode).find((node) => node.tagName === name);

// Whether a script fills the page: its body holds only empty elements with an
// id, such as `<div id="root">`. A framework then owns every element drawn,
// and the page's own tags would only be wrappers around them on the canvas.
export function isShell(source: string): boolean {
  const root = childNamed(parse(source), "html");
  const body = root && childNamed(root, "body");
  const drawn = (body?.childNodes ?? []).filter(isDrawn);

  return drawn.length > 0 && drawn.every(isMount);
}
