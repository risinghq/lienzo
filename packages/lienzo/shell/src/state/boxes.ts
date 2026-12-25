import type { Boxes } from "../../../src/bridge/protocol.ts";
import { perFrame } from "./told.ts";

export const [boxesOf, setBoxes] = perFrame<Boxes>();
