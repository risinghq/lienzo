// What the canvas and the dev server say to each other. The canvas imports
// only this file from the server's side.

export const BASE = "/__lienzo/";
export const API = `${BASE}api/`;
export const ATTRIBUTE = "data-lz";

// `changed` lists the files a command wrote, relative to the project root.
export type Result =
  | { ok: true; changed: string[]; data?: unknown }
  | { ok: false; reason: string };

// What `element.get` returns. null marks a class list or text the source
// computes, which no command can set.
export type ElementData = { tag: string; classes: string | null; text: string | null };

export type ProjectInfo = { name: string; classAttribute: "className" | "class" };
