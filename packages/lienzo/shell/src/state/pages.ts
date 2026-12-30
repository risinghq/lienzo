import { createSignal } from "solid-js";
import type { PageData } from "../../../src/protocol.ts";
import { read } from "../api.ts";
import { ask } from "./bridge.ts";
import { documents, frames } from "./frames.ts";
import { stories, storyPath } from "./stories.ts";

// A page of the project that a frame can open. `label` is what a person knows
// it by.
export type Page = { label: string; path: string };

const [routes, setRoutes] = createSignal<string[]>([]);
const [links, setLinks] = createSignal<string[]>([]);

const withoutSlash = (path: string) => path.replace(/(.)\/$/, "$1");

// The pages the router serves, the ones on the canvas and the ones those link
// to, by address. A dev server that runs Storybook serves its stories instead.
export function pages(): Page[] {
  if (stories().length > 0) {
    return stories().map(({ id, title, name }) => ({
      label: `${title} / ${name}`,
      path: storyPath(id),
    }));
  }

  const known = new Map<string, string>();
  for (const path of [...routes(), ...frames.map(({ path }) => path), ...links()]) {
    if (!known.has(withoutSlash(path))) known.set(withoutSlash(path), path);
  }

  return [...known.values()]
    .sort((one, other) => one.localeCompare(other))
    .map((path) => ({ label: path, path }));
}

// Reads them again, as a page can be new since the last time. A frame that does
// not answer adds nothing and holds up no other.
export function findPages() {
  void read("page.list", {}).then((result) => {
    if (result.ok) setRoutes((result.data as PageData[]).map(({ path }) => path));
  });

  for (const id of documents.keys()) {
    ask(id, "links", {}).then(
      (found) => setLinks((before) => [...new Set([...before, ...found])]),
      () => {},
    );
  }
}

// The part of an address that waits for a value: `[id]` in `/house/[id]`.
export function parameterOf(address: string): string | undefined {
  return /\[[^/]*\]/.exec(address.split("?")[0]!)?.[0];
}

// The address that "Add frame" opens with, for one that waits for a value.
export const [asked, setAsked] = createSignal<string>();
