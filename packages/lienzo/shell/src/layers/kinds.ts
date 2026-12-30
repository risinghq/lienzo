import {
  Box,
  LetterH as Heading,
  Image,
  Link,
  List,
  Minus,
  MousePointerClick as Pointer,
  PanelTop as Panel,
  TextCursorInput as Input,
  Type,
} from "lucide";
import type { IconNode } from "../parts/Icon.tsx";

const KINDS: [IconNode, string[]][] = [
  [Heading, ["h1", "h2", "h3", "h4", "h5", "h6"]],
  [Type, ["p", "span", "strong", "em", "small", "label", "blockquote", "code", "time", "b", "i"]],
  [Image, ["img", "picture", "svg", "video", "canvas", "figure"]],
  [Link, ["a"]],
  [Pointer, ["button", "summary"]],
  [Input, ["input", "textarea", "select"]],
  [Minus, ["hr"]],
  [List, ["ul", "ol", "dl", "li", "dt", "dd"]],
  [Panel, ["main", "header", "footer", "nav", "section", "article", "aside", "form"]],
];

const BY_TAG = new Map(KINDS.flatMap(([icon, tags]) => tags.map((tag) => [tag, icon] as const)));

export function iconOf(tag: string): IconNode {
  return BY_TAG.get(tag) ?? Box;
}
