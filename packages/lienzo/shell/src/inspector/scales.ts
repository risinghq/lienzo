// A row of the inspector: one Tailwind utility and the steps it offers.
export type Scale = { label: string; prefix: string; steps: string[] };

export const scales: Scale[] = [
  { label: "Relleno", prefix: "p", steps: ["0", "1", "2", "3", "4", "6", "8", "12"] },
  { label: "Separación", prefix: "gap", steps: ["0", "1", "2", "3", "4", "6", "8"] },
  { label: "Texto", prefix: "text", steps: ["xs", "sm", "base", "lg", "xl", "2xl", "4xl"] },
  { label: "Radio", prefix: "rounded", steps: ["none", "sm", "md", "lg", "xl", "full"] },
];
