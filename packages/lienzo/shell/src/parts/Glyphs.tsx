import type { JSX } from "solid-js";

export type SideName = "top" | "right" | "bottom" | "left";

const INSIDE: Record<SideName, string> = {
  top: "M4 4.5h6",
  right: "M9.5 4v6",
  bottom: "M4 9.5h6",
  left: "M4.5 4v6",
};

const OUTSIDE: Record<SideName, string> = {
  top: "M2 1.5h10",
  right: "M12.5 2v10",
  bottom: "M2 12.5h10",
  left: "M1.5 2v10",
};

// A box with a bar on the side a space is on: in it for a padding, out of it
// for a margin.
export function SpaceGlyph(props: { side: SideName; outside?: boolean }) {
  const box = () => (props.outside ? "M4 4h6v6H4z" : "M1.5 1.5h11v11h-11z");
  const bar = () => (props.outside ? OUTSIDE : INSIDE)[props.side];

  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 14 14"
      fill="none"
      stroke="currentColor"
      aria-hidden="true"
    >
      <path d={box()} opacity="0.45" />
      <path d={bar()} stroke-width="1.75" stroke-linecap="round" />
    </svg>
  );
}

// One letter for a value no picture says better.
export function Letter(props: { children: JSX.Element }) {
  return <span class="text-small text-muted">{props.children}</span>;
}
