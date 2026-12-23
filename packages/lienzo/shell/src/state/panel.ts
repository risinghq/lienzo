import { createSignal } from "solid-js";

export type PanelId = "layers" | "insert" | "tokens" | "stories" | "flow" | "notes" | "changes";

export const [panel, setPanel] = createSignal<PanelId>("layers");
