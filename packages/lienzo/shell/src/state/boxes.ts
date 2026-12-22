import { createStore } from "solid-js/store";
import type { Boxes } from "../../../src/bridge/protocol.ts";

export const [boxes, setBoxes] = createStore<Record<string, Boxes | undefined>>({});
