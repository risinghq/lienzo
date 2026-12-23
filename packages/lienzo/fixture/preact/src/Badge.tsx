import type { ComponentChildren } from "preact";

type Props = { id: string; tone?: "calm" | "loud"; children: ComponentChildren };

export function Badge({ id, tone = "calm", children }: Props) {
  return (
    <span id={id} data-tone={tone}>
      {children}
    </span>
  );
}
