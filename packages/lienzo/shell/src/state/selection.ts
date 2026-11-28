import { createSignal } from "solid-js";

// A node on a page. One source element can draw many nodes, so `at` names the
// element and `index` picks one of its nodes. Both survive a hot reload.
export type Target = { frame: string; at: string; index: number };

export const [selected, setSelected] = createSignal<Target>();
export const [hovered, setHovered] = createSignal<Target>();
