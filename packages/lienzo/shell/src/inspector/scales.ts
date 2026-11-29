export type Scale = { label: string; prefix: string; steps: string[] };

export const scales: Scale[] = [
  { label: "Padding", prefix: "p", steps: ["0", "1", "2", "3", "4", "6", "8", "12"] },
  { label: "Gap", prefix: "gap", steps: ["0", "1", "2", "3", "4", "6", "8"] },
  { label: "Text", prefix: "text", steps: ["xs", "sm", "base", "lg", "xl", "2xl", "4xl"] },
  { label: "Radius", prefix: "rounded", steps: ["none", "sm", "md", "lg", "xl", "full"] },
];
