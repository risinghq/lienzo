import Box from "lucide-solid/icons/box";
import Heading from "lucide-solid/icons/letter-h";
import Image from "lucide-solid/icons/image";
import Link from "lucide-solid/icons/link";
import List from "lucide-solid/icons/list";
import Minus from "lucide-solid/icons/minus";
import Pointer from "lucide-solid/icons/mouse-pointer-click";
import Panel from "lucide-solid/icons/panel-top";
import Input from "lucide-solid/icons/text-cursor-input";
import Type from "lucide-solid/icons/type";
import type { Icon } from "../parts/Icon.ts";

const KINDS: [Icon, string[]][] = [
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

export function iconOf(tag: string): Icon {
  return BY_TAG.get(tag) ?? Box;
}
