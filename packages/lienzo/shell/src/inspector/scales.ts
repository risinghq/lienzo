// The steps of a Tailwind theme that most designs use, by the utility that
// takes them and the property it states.
export type Scale = { label: string; prefix: string; property: string; steps: string[] };

export const scales = {
  padding: {
    label: "Padding",
    prefix: "p",
    property: "padding",
    steps: ["0", "1", "2", "3", "4", "6", "8", "12"],
  },
  gap: {
    label: "Gap",
    prefix: "gap",
    property: "gap",
    steps: ["0", "1", "2", "3", "4", "6", "8"],
  },
  text: {
    label: "Text size",
    prefix: "text",
    property: "font-size",
    steps: ["xs", "sm", "base", "lg", "xl", "2xl", "4xl"],
  },
  radius: {
    label: "Radius",
    prefix: "rounded",
    property: "border-radius",
    steps: ["none", "sm", "md", "lg", "xl", "full"],
  },
  shadow: {
    label: "Shadow",
    prefix: "shadow",
    property: "box-shadow",
    steps: ["none", "sm", "md", "lg", "xl", "2xl"],
  },
} satisfies Record<string, Scale>;
