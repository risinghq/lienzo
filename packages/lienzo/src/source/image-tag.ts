import type { Node } from "./estree.ts";
import { importsIn, type Import } from "./jsx/import.ts";

// A framework's image component, by the framework. It draws one `<img>` and
// passes on to it every attribute it does not know.
export type ImageTag = "next" | "astro";

type Component = Pick<Import, "from" | "exported"> & { tag: ImageTag };

const COMPONENTS: Component[] = [
  { tag: "next", from: "next/image", exported: "default" },
  { tag: "next", from: "next/legacy/image", exported: "default" },
  { tag: "astro", from: "astro:assets", exported: "Image" },
  { tag: "astro", from: "astro:assets", exported: "Picture" },
];

// The image components a program imports, by the name it gives each.
export function imageTagsOf(program: Node): Map<string, ImageTag> {
  const tags = new Map<string, ImageTag>();

  for (const { from, exported, name } of importsIn(program)) {
    const known = COMPONENTS.find((one) => one.from === from && one.exported === exported);
    if (known) tags.set(name, known.tag);
  }

  return tags;
}
