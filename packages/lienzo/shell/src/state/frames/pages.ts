import { createSignal } from "solid-js";
import { linksOf } from "../../../../src/bridge/links.ts";
import type { PageData } from "../../../../src/protocol.ts";
import { read } from "../../api.ts";
import { ask } from "./bridge.ts";
import { documents, frames, type Frame } from "./frames.ts";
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

// An address that a route with a parameter serves, and where the value of its
// first parameter is in it.
export type Example = { address: string; start: number; end: number };

// The addresses that a route serves, with the value of each parameter as a group.
function servedBy(route: string): RegExp {
  const pattern = withoutSlash(route)
    .split(/(\[\[?[^/\]]*\]\]?)/)
    .map((part) => {
      if (!part.startsWith("[")) return RegExp.escape(part);
      return part.includes("...") ? "(.+)" : "([^/]+)";
    })
    .join("");

  return new RegExp(`^${pattern}/?$`, "d");
}

// The pages as a person thinks of a site: one for each route, however many
// addresses it serves.
export function sitePages(): string[] {
  const open = routes()
    .filter((path) => parameterOf(path))
    .map(servedBy);

  return pages()
    .map(({ path }) => path)
    .filter((path) => parameterOf(path) || !open.some((route) => route.test(pathIn(path))));
}

const pathIn = (address: string) => address.split(/[?#]/)[0]!;

// The frame on the canvas that shows the page, or one that the route serves.
export function frameOn(page: string): Frame | undefined {
  const served = parameterOf(page) ? servedBy(page) : undefined;

  return frames.find(({ path }) => {
    const shown = pathIn(path);
    return served ? served.test(shown) : withoutSlash(shown) === withoutSlash(pathIn(page));
  });
}

function exampleIn(addresses: string[], route: string): Example | undefined {
  const served = servedBy(route);

  for (const address of addresses) {
    const value = parameterOf(address) ? undefined : served.exec(address)?.indices?.[1];
    if (value) return { address, start: value[0], end: value[1] };
  }
}

// Each page asked for is one the dev server may have to build first.
const MOST_READ = 4;

// The pages likely to link to what the route serves: the ones whose address
// starts as it does, such as `/houses` for `/house/[id]`, and the first page.
function linkingTo(route: string): string[] {
  const start = withoutSlash(route.slice(0, route.indexOf("[")));
  const near = routes().filter((path) => !parameterOf(path) && path.startsWith(start));

  return [...new Set([...near.slice(0, MOST_READ), "/"])];
}

async function linksOn(path: string): Promise<string[]> {
  const response = await fetch(path);
  if (!response.ok) return [];
  const page = new DOMParser().parseFromString(await response.text(), "text/html");

  return linksOf(page, response.url);
}

// A real address for the route: one the canvas knows, or else one that a page
// of the project links to in the HTML its server sends.
export async function exampleOf(route: string): Promise<Example | undefined> {
  const known = exampleIn(
    pages().map(({ path }) => path),
    route,
  );
  if (known) return known;

  for (const path of linkingTo(route)) {
    const example = exampleIn(await linksOn(path).catch(() => []), route);
    if (example) return example;
  }
}

// The address that "Add frame" opens with, for one that waits for a value.
export const [asked, setAsked] = createSignal<string>();
