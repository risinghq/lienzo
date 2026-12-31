import { nameOfState, stateNamed, type WindowState } from "../protocol.ts";

// The state the page was opened in, which its window's name holds.
export const windowState = (): WindowState | null => stateNamed(window.name);

export function keepState(state: WindowState) {
  window.name = nameOfState(state);
}
