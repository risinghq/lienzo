import type { Boxes } from "../../../../src/bridge/protocol.ts";
import { perFrame } from "../lib/told.ts";

export const [boxesOf, setBoxes] = perFrame<Boxes>();
