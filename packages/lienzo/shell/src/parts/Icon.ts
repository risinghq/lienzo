import type { JSX } from "solid-js";

// An icon of lucide, as its own module exports it.
export type Icon = (props: {
  size?: number;
  "stroke-width"?: number;
  class?: string;
}) => JSX.Element;
