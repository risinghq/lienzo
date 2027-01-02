import { perFrame } from "../lib/told.ts";

// How far the page of a frame has come. Without a stage it has not loaded, or
// the frame runs no page. `loaded` shows what the page shows, and `drawn` also
// answers the canvas.
type Stage = "loaded" | "drawn";

const [stageOf, setStage, changeStage] = perFrame<Stage>();

export const hasLoaded = (frame: string) => stageOf(frame) !== undefined;
export const isReady = (frame: string) => stageOf(frame) === "drawn";

// The browser can say that a page loaded after the page said that it drew.
export const pageLoaded = (frame: string) => changeStage(frame, (was) => was ?? "loaded");

export const pageDrew = (frame: string) => setStage(frame, "drawn");

// A page that starts again keeps the last one in view until it shows something.
export const pageStarted = (frame: string) => changeStage(frame, (was) => was && "loaded");

export const pageStopped = (frame: string) => setStage(frame, undefined);
