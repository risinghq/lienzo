import { createStore } from "solid-js/store";
import type { Box } from "../../../src/bridge/protocol.ts";

export const [boxes, setBoxes] = createStore<
  Record<string, { hover: Box | null; selected: Box | null } | undefined>
>({});
