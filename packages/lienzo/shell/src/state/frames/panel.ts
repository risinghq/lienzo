import { createSignal } from "solid-js";

export type PanelId =
  | "layers"
  | "insert"
  | "tokens"
  | "stories"
  | "flow"
  | "notes"
  | "changes"
  | "history"
  | "problems";

// Below it the side card would cover the page a person works on.
export const NARROW = 768;

const [panel, showPanel] = createSignal<PanelId>("layers");
const [isOpen, setIsOpen] = createSignal(window.innerWidth >= NARROW);

export { isOpen, panel, setIsOpen };

// Whether only the pages show, with every card over the canvas put away.
export const [isBare, setIsBare] = createSignal(false);

// Asking for a panel shows it, also when the side card is folded.
export function setPanel(id: PanelId) {
  showPanel(id);
  setIsOpen(true);
}
