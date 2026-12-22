import ejiri from "../prints/ejiri.webp";
import kajikazawa from "../prints/kajikazawa.webp";
import kazusa from "../prints/kazusa.webp";
import redFuji from "../prints/red-fuji.webp";
import redFujiSmall from "../prints/red-fuji-small.webp";
import storm from "../prints/storm.webp";
import wave from "../prints/wave.webp";

export type Item = Record<string, string>;

export type Node = {
  id: string;
  tag: string;
  classes: string[];
  // The expression the source holds when the class is not a literal.
  computed?: string;
  text?: string;
  // A field of the item an ancestor's `each` repeats.
  field?: string;
  src?: string;
  each?: { list: string; as: string; items: Item[] };
  children?: Node[];
};

export type Doc = {
  file: string;
  name: string;
  tokens: Record<string, string>;
  root: Node;
};

export function nodesOf(node: Node): Node[] {
  return [node, ...(node.children ?? []).flatMap(nodesOf)];
}

const list = (classes: string) => classes.split(" ");

const PRINTS: Item[] = [
  { title: "South Wind, Clear Sky", src: redFujiSmall },
  { title: "Kajikazawa in Kai Province", src: kajikazawa },
  { title: "At Sea off Kazusa", src: kazusa },
  { title: "Ejiri in Suruga Province", src: ejiri },
];

export const SEA = "#14365c";
export const VERMILION = "#9c3322";
export const PINE = "#1d4a43";
export const INK = "#1b1a1f";
const FOAM = "#f5ecd7";

export const views: Doc = {
  file: "src/Views.tsx",
  name: "Views",
  tokens: { "--color-sea": SEA, "--color-foam": FOAM },
  root: {
    id: "page",
    tag: "main",
    classes: list("flex flex-col bg-sea text-foam"),
    children: [
      {
        id: "hero",
        tag: "header",
        classes: list("grid md:grid-cols-2"),
        children: [
          {
            id: "wave",
            tag: "img",
            src: wave,
            classes: list("aspect-4/3 w-full object-cover md:order-last"),
          },
          {
            id: "intro",
            tag: "div",
            classes: list("flex flex-col items-start justify-end gap-4 p-6 xl:gap-6 xl:p-14"),
            children: [
              {
                id: "title",
                tag: "h1",
                text: "Thirty-six Views of Mount Fuji",
                classes: list(
                  "text-4xl font-semibold leading-none tracking-tight text-balance xl:text-7xl",
                ),
              },
              {
                id: "lead",
                tag: "p",
                text: "Hokusai drew one mountain from the sea, the road and the rice fields.",
                classes: list("text-base leading-snug xl:text-xl"),
              },
              {
                id: "button",
                tag: "a",
                text: "See the prints",
                classes: list("rounded-full bg-foam px-5 py-3 text-sm font-medium text-sea"),
              },
            ],
          },
        ],
      },
      {
        id: "prints",
        tag: "section",
        classes: list("grid grid-cols-2 gap-4 p-6 xl:grid-cols-4 xl:p-14"),
        children: [
          {
            id: "print",
            tag: "figure",
            classes: list("flex flex-col gap-2"),
            each: { list: "prints", as: "print", items: PRINTS },
            children: [
              {
                id: "image",
                tag: "img",
                field: "src",
                classes: list("aspect-3/2 w-full object-cover"),
              },
              {
                id: "caption",
                tag: "figcaption",
                field: "title",
                classes: list("text-sm leading-snug"),
              },
            ],
          },
        ],
      },
    ],
  },
};

const FACTS: Item[] = [
  { name: "The print", text: "Ink and colour on paper, from carved wood blocks, about 1830." },
  { name: "The mountain", text: "At dawn in late summer the bare slope can turn this red." },
  { name: "The sky", text: "Prussian blue, a pigment then new to Japanese printmakers." },
];

export const detail: Doc = {
  file: "src/RedFuji.tsx",
  name: "RedFuji",
  tokens: { "--color-slope": VERMILION, "--color-foam": FOAM },
  root: {
    id: "page",
    tag: "main",
    classes: list("flex flex-col bg-slope text-foam"),
    children: [
      {
        id: "image",
        tag: "img",
        src: redFuji,
        classes: list("aspect-3/2 w-full object-cover md:aspect-2/1 xl:aspect-5/2"),
      },
      {
        id: "body",
        tag: "section",
        classes: list("grid grid-cols-1 gap-6 p-6 md:grid-cols-2 md:p-10 xl:grid-cols-4"),
        children: [
          {
            id: "title",
            tag: "h1",
            text: "South Wind, Clear Sky",
            classes: list("text-4xl font-semibold leading-none tracking-tight text-balance"),
          },
          {
            id: "fact",
            tag: "div",
            classes: list("flex flex-col gap-2"),
            each: { list: "facts", as: "fact", items: FACTS },
            children: [
              { id: "name", tag: "h2", field: "name", classes: list("text-lg font-semibold") },
              { id: "text", tag: "p", field: "text", classes: list("text-base leading-snug") },
            ],
          },
        ],
      },
    ],
  },
};

export const stormCard: Doc = {
  file: "src/Storm.tsx",
  name: "Storm",
  tokens: { "--color-ink": INK, "--color-foam": FOAM },
  root: {
    id: "page",
    tag: "article",
    classes: list("flex flex-col bg-ink text-foam"),
    children: [
      {
        id: "image",
        tag: "img",
        src: storm,
        classes: list("aspect-3/2 w-full object-cover"),
      },
      {
        id: "body",
        tag: "div",
        classes: list("flex flex-col items-start gap-4 p-6"),
        children: [
          {
            id: "title",
            tag: "h2",
            text: "Storm below Mount Fuji",
            classes: list("text-4xl font-semibold leading-none tracking-tight text-balance"),
          },
          {
            id: "lead",
            tag: "p",
            text: "Lightning strikes the foot of the mountain while the summit stays clear.",
            classes: list("text-base leading-snug"),
          },
        ],
      },
    ],
  },
};

export const shipCard: Doc = {
  file: "src/Ship.tsx",
  name: "Ship",
  tokens: { "--color-pine": PINE, "--color-foam": FOAM },
  root: {
    id: "page",
    tag: "article",
    classes: list("flex flex-col gap-4 bg-pine p-6 text-foam"),
    children: [
      {
        id: "image",
        tag: "img",
        src: kazusa,
        classes: list("aspect-3/2 w-full object-cover"),
      },
      {
        id: "caption",
        tag: "p",
        text: "At Sea off Kazusa",
        classes: list("bg-foam p-4 text-lg font-semibold text-pine"),
        computed: "tone(print)",
      },
    ],
  },
};
