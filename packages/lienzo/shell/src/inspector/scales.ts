// The steps of a Tailwind theme that most designs use, by the utility that
// takes them.
export type Scale = { label: string; prefix: string; steps: string[] };

export const scales = {
  padding: { label: "Padding", prefix: "p", steps: ["0", "1", "2", "3", "4", "6", "8", "12"] },
  gap: { label: "Gap", prefix: "gap", steps: ["0", "1", "2", "3", "4", "6", "8"] },
  text: {
    label: "Text size",
    prefix: "text",
    steps: ["xs", "sm", "base", "lg", "xl", "2xl", "4xl"],
  },
  radius: {
    label: "Radius",
    prefix: "rounded",
    steps: ["none", "sm", "md", "lg", "xl", "full"],
  },
  shadow: {
    label: "Shadow",
    prefix: "shadow",
    steps: ["none", "sm", "md", "lg", "xl", "2xl"],
  },
} satisfies Record<string, Scale>;
