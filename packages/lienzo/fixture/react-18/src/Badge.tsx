import type { ReactNode } from "react";

type Props = { id: string; tone?: "calm" | "loud"; children: ReactNode };

export function Badge({ id, tone = "calm", children }: Props) {
  return (
    <span id={id} data-tone={tone}>
      {children}
    </span>
  );
}
