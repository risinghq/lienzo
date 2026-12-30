import { perFrame } from "./told.ts";

const [isTold, setTold] = perFrame<true>();

// Whether the page of a frame has drawn and answers the canvas.
export const isReady = (frame: string) => isTold(frame) === true;

export const setReady = (frame: string, ready: boolean) => setTold(frame, ready || undefined);
