import type { Events } from "../../../../src/bridge/protocol.ts";
import { perFrame } from "../lib/told.ts";

const [scrollTold, setScroll] = perFrame<Events["scroll"]>();
export { setScroll };

const TOP = { x: 0, y: 0 };

// How far the page of each frame is scrolled.
export const scrollOf = (frame: string) => scrollTold(frame) ?? TOP;
