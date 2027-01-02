import type { IncomingMessage } from "node:http";
import { DATA_KINDS, type PageView } from "../protocol.ts";
import { flow as flowShape } from "../step.ts";
import { callerOf, whoOf } from "./caller.ts";
import type { Visitor } from "./frame-pictures.ts";
import { siteOf } from "./http.ts";

// The largest side a frame can have.
const LARGEST_SIDE = 8_000;

// A guest's pages are drawn signed out: the browser that draws them runs on the
// developer's machine.
export function visitorOf(request: IncomingMessage, storage: unknown): Visitor {
  const site = siteOf(request);
  const who = whoOf(callerOf(request));
  if (who === "guest") return { who, site, signedIn: { cookies: "", storage: {} } };

  const kept = Object.entries(storage ?? {}).filter(([, value]) => typeof value === "string");
  const signedIn = { cookies: request.headers.cookie ?? "", storage: Object.fromEntries(kept) };

  return { who, site, signedIn };
}

const isSide = (side: unknown) =>
  Number.isInteger(side) && Number(side) > 0 && Number(side) <= LARGEST_SIDE;

// Whether it is a page of the site, at a size a frame can have.
export function isViewOf(site: string, view: unknown): view is PageView {
  const { path, width, height, data, flow } = (view ?? {}) as Partial<PageView>;
  if (typeof path !== "string" || !isSide(width) || !isSide(height)) return false;
  if (data && !(DATA_KINDS.includes(data.as) && Array.isArray(data.of))) return false;
  if (flow && !flowShape.safeParse(flow).success) return false;

  return URL.parse(path, site)?.origin === new URL(site).origin;
}
