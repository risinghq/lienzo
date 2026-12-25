import type { ReactNode } from "react";

type Props = {
  tone?: "ink" | "quiet";
  size?: "medium" | "large";
  children: ReactNode;
};

const tones = {
  ink: "bg-ink text-paper hover:bg-indigo",
  quiet: "border border-ink/25 hover:border-ink",
};

const sizes = {
  medium: "h-10 px-4 text-sm",
  large: "h-13 px-6 text-base",
};

export function Button({ tone = "ink", size = "medium", children }: Props) {
  return (
    <button
      type="button"
      className={`inline-flex shrink-0 items-center justify-center rounded-sm font-medium whitespace-nowrap transition-colors ${tones[tone]} ${sizes[size]}`}
    >
      {children}
    </button>
  );
}
