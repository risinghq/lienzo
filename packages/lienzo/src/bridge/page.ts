import { ATTRIBUTE, OVERRIDES, VARIATION, VERSION } from "../protocol.ts";
import { coveredBy, holderOf } from "./area.ts";
import { componentsOf, drawnBy } from "./components.ts";
import { queriesHold, type Queried } from "./containers.ts";
import { gapsOf } from "./gaps.ts";
import { insetsOf } from "./insets.ts";
import { carry, landingAt } from "./landing.ts";
import { placesOf } from "./places.ts";
import { endPreview, isPreviewing, preview } from "./preview.ts";
import { record } from "./record.ts";
import { guidesOf, snapsOf } from "./snap.ts";
import { animationsOf, force, playback, refreshForced, scrub } from "./state.ts";
import { nextFrame, setStill, wireStill } from "./still.ts";
import { themeIn } from "./theme.ts";
import { variationsIn } from "./variations.ts";
import {
  CHANNEL,
  isCall,
  type Box,
  type Boxes,
  type Call,
  type Events,
  type Matched,
  type Methods,
  type PageLayer,
  type Ref,
} from "./protocol.ts";

// Runs inside a framed page. It answers the canvas that frames it and tells
// the canvas what the person does in the page. It hears only its parent window,
// and only when the message comes from the canvas origin the server names.

declare global {
  // Set by the script that carries this bundle: the origin of the canvas.
  var __lienzoCanvas: string | undefined;
}

// A mirrored page is a `srcdoc`, whose location has no origin of its own.
const canvas = globalThis.__lienzoCanvas ?? globalThis.origin;

function tell<K extends keyof Events>(event: K, data: Events[K]) {
  parent.postMessage({ channel: CHANNEL, event, data }, canvas);
}

const slot = (at: string) => `[${ATTRIBUTE}="${CSS.escape(at)}"]`;

// A node the source does not stamp has `at` "" and its position among every
// element of the body, in document order.
const UNSTAMPED = "";

const domNodes = () => [...document.body.querySelectorAll("*")];

// A component's tag stamps no node, so its location stands for what it drew.
// Finding that reads every node, and a tracked node is looked up each animation
// frame, so it is kept until the page changes.
const drawn = new Map<string, Element[]>();

function drawnAt(at: string): Element[] {
  const held = drawn.get(at) ?? drawnBy(at, document.body.querySelectorAll("*"));
  drawn.set(at, held);

  return held;
}

function nodesOf(at: string): Element[] {
  if (at === UNSTAMPED) return domNodes();
  const stamped = document.querySelectorAll(slot(at));

  return stamped.length > 0 ? [...stamped] : drawnAt(at);
}

function nodeOf(ref: Ref): Element | undefined {
  return nodesOf(ref.at)[ref.index];
}

// The nearest stamped node at or above the element, else the element itself
// as an unstamped node.
function refOf(node: Element): Ref | null {
  const stamped = node.closest(`[${ATTRIBUTE}]`);
  const at = stamped?.getAttribute(ATTRIBUTE);
  if (stamped && at) return { at, index: nodesOf(at).indexOf(stamped) };

  const index = domNodes().indexOf(node);
  return index < 0 ? null : { at: UNSTAMPED, index };
}

// A page the source stamps shows its stamped nodes. A page with none shows
// every element, so a person can still pick and read one.
function layers(): PageLayer[] {
  return document.body.querySelector(`[${ATTRIBUTE}]`) ? stampedLayers() : domLayers();
}

const HIDDEN_TAGS = new Set(["script", "style", "link", "meta", "noscript", "template"]);
const MAX_DOM_LAYERS = 3000;

function domLayers(): PageLayer[] {
  const roots: PageLayer[] = [];
  const built = new Map<Element, PageLayer>();

  domNodes()
    .slice(0, MAX_DOM_LAYERS)
    .forEach((node, index) => {
      if (HIDDEN_TAGS.has(node.localName)) return;

      const layer: PageLayer = { ref: { at: UNSTAMPED, index }, tag: node.localName, children: [] };
      built.set(node, layer);

      const parent = node.parentElement && built.get(node.parentElement);
      (parent?.children ?? roots).push(layer);
    });

  return roots;
}

function stampedLayers(): PageLayer[] {
  const roots: PageLayer[] = [];
  const built = new Map<Element, PageLayer>();
  const counts = new Map<string, number>();

  for (const node of document.body.querySelectorAll(`[${ATTRIBUTE}]`)) {
    const at = node.getAttribute(ATTRIBUTE) ?? "";
    const index = counts.get(at) ?? 0;
    counts.set(at, index + 1);

    const layer: PageLayer = { ref: { at, index }, tag: node.localName, children: [] };
    built.set(node, layer);

    // Document order puts every ancestor in `built` before its descendants.
    const parent = node.parentElement?.closest(`[${ATTRIBUTE}]`);
    const siblings = (parent && built.get(parent)?.children) || roots;
    siblings.push(layer);
  }

  return roots;
}

function computed(ref: Ref, properties: string[]): Record<string, string> | null {
  const node = nodeOf(ref);
  if (!node) return null;

  const style = getComputedStyle(node);

  return Object.fromEntries(properties.map((name) => [name, style.getPropertyValue(name)]));
}

// Vite names the module of each `<style>` it injects, `/src/App.svelte?svelte&
// type=style&lang.css`; the path before the query is the file.
function fileOf(sheet: CSSStyleSheet): string | undefined {
  const id = (sheet.ownerNode as Element | null)?.getAttribute?.("data-vite-dev-id");

  return id?.startsWith("/") ? id.split("?")[0] : undefined;
}

// A `<style>` holds its text. A linked sheet is fetched as a `<link>` asks for
// it: Vite answers any other request for a `.css` file with a script.
async function textOf(sheet: CSSStyleSheet): Promise<string | undefined> {
  const owner = sheet.ownerNode;
  if (owner?.nodeName === "STYLE") return owner.textContent ?? undefined;
  if (!sheet.href) return undefined;

  try {
    const headers = { accept: "text/css,*/*;q=0.1" };

    return await (await fetch(sheet.href, { headers })).text();
  } catch {
    return undefined;
  }
}

// The rules of a group that hold in this page: a `@media` query the viewport
// meets, a `@supports` condition the browser meets, and every `@layer` block.
// A `@container` query holds for some nodes and not others, so `queriesHold`
// settles it for each rule in it.
function heldRules(rule: CSSRule): CSSRuleList | undefined {
  if (rule instanceof CSSMediaRule) {
    return matchMedia(rule.conditionText).matches ? rule.cssRules : undefined;
  }
  if (rule instanceof CSSSupportsRule) {
    return CSS.supports(rule.conditionText) ? rule.cssRules : undefined;
  }

  return rule instanceof CSSLayerBlockRule || rule instanceof CSSContainerRule
    ? rule.cssRules
    : undefined;
}

// The style rules that match the node, whether or not the queries around them
// hold for it.
function matchingIn(
  rules: CSSRuleList,
  node: Element,
  queries: string[] = [],
): (Queried & { rule: CSSStyleRule })[] {
  return [...rules].flatMap((rule) => {
    if (!(rule instanceof CSSStyleRule)) {
      const held = heldRules(rule);
      const inner = rule instanceof CSSContainerRule ? [...queries, rule.conditionText] : queries;

      return held ? matchingIn(held, node, inner) : [];
    }

    try {
      return node.matches(rule.selectorText)
        ? [{ rule, selector: rule.selectorText, queries }]
        : [];
    } catch {
      return [];
    }
  });
}

function matchingInSheet(sheet: CSSStyleSheet, node: Element): CSSStyleRule[] {
  try {
    const found = matchingIn(sheet.cssRules, node);
    const held = queriesHold(node, found);

    return found.flatMap(({ rule }, at) => (held[at] ? [rule] : []));
  } catch {
    return [];
  }
}

async function matched(ref: Ref): Promise<Matched[] | null> {
  const node = nodeOf(ref);
  if (!node) return null;

  const found = await Promise.all(
    [...document.styleSheets].map(async (sheet) => {
      const rules = matchingInSheet(sheet, node);
      const css = rules.length ? await textOf(sheet) : undefined;
      if (css === undefined) return [];

      const places = placesOf(sheet.cssRules, css);
      const offsets = rules.flatMap((rule) => places.get(rule) ?? []);
      const from = fileOf(sheet);

      return offsets.length ? [{ css, offsets, ...(from && { from }) }] : [];
    }),
  );

  return found.flat();
}

// A node the page does not lay out, such as a hidden version, has no box.
function boxOf(node: Element | null | undefined): Box | null {
  if (!node || node.getClientRects().length === 0) return null;

  const { x, y, width, height } = node.getBoundingClientRect();

  return { x, y, width, height, tag: node.localName };
}

// The boxes of the tracked nodes, told whenever one changes. Pages scroll,
// reflow and hot reload on their own, so they are measured every animation
// frame while a node is tracked, instead of on a list of events that could
// miss one.
let tracked: Methods["track"]["params"] = { hover: null, selected: null, others: [], marks: [] };
let last: string | null = null;
let measuring = false;

function measure() {
  const selected = tracked.selected && nodeOf(tracked.selected);
  const now: Boxes = {
    hover: boxOf(tracked.hover && nodeOf(tracked.hover)),
    selected: boxOf(selected),
    others: tracked.others.flatMap((ref) => boxOf(nodeOf(ref)) ?? []),
    marks: tracked.marks.flatMap((ref) => {
      const box = boxOf(nodeOf(ref));
      return box ? { ref, box } : [];
    }),
    gaps: selected ? gapsOf(selected) : [],
    guides: selected && isPreviewing() ? guidesOf() : [],
  };

  const key = JSON.stringify(now);
  if (key !== last) {
    last = key;
    tell("boxes", now);
  }

  measuring = Boolean(tracked.hover || tracked.selected || tracked.marks.length > 0);
  if (measuring) nextFrame(measure);
}

function track(refs: Methods["track"]["params"]): null {
  tracked = refs;
  // The canvas drops what it knew when it names other nodes, so the first
  // measure of them is always told.
  last = null;
  if (!measuring) {
    measuring = true;
    nextFrame(measure);
  }

  return null;
}

// A rule in the page's own head outlives a hot update that redraws the node.
const hiding = new Set<string>();
const veil = document.createElement("style");

function hide({ at, hidden }: Methods["hide"]["params"]): null {
  if (at === UNSTAMPED) throw new Error("only a stamped element can be hidden");
  if (hidden) hiding.add(at);
  else hiding.delete(at);

  veil.textContent = [...hiding].map((one) => `${slot(one)}{visibility:hidden!important}`).join("");
  if (!veil.isConnected) document.head.append(veil);

  return null;
}

const recording = record((step) => tell("step", step));
const setTheme = themeIn();
const variations = variationsIn(refOf, (held) => tell("variations", held));

const METHODS: { [K in keyof Methods]: (params: Methods[K]["params"]) => unknown } = {
  record: ({ on }) => {
    recording.set(on);

    return null;
  },
  count: ({ at }) => nodesOf(at).length,
  layers: () => layers(),
  nodeAt: ({ x, y }) => {
    const node = document.elementFromPoint(x, y);

    return node && refOf(node);
  },
  holder: (drawn) => {
    const node = holderOf(drawn);
    const ref = node && refOf(node);
    if (!ref) return null;

    const { x, y } = node.getBoundingClientRect();
    return { ref, area: { ...drawn, x: drawn.x - x, y: drawn.y - y } };
  },
  covered: ({ ref, area }) => {
    const node = nodeOf(ref);
    if (!node) return [];

    const { x, y } = node.getBoundingClientRect();
    const onPage = { ...area, x: area.x + x, y: area.y + y };
    return coveredBy(onPage, node).flatMap((covered) => refOf(covered) ?? []);
  },
  computed: ({ ref, properties }) => computed(ref, properties),
  matched: ({ ref }) => matched(ref),
  texts: ({ ref }) =>
    [...(nodeOf(ref)?.childNodes ?? [])]
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.nodeValue ?? ""),
  components: ({ ref }) => {
    const node = nodeOf(ref);

    return node ? componentsOf(node) : [];
  },
  track,
  hide,
  theme: ({ theme }) => {
    setTheme(theme);
    notify();

    return null;
  },
  show: ({ version, reveal }) => {
    variations.show(version, reveal);

    return null;
  },
  preview: ({ id, at, styles }) => {
    if (at.includes(UNSTAMPED)) throw new Error("only a stamped element can be previewed");
    preview(id, at.map(slot).join(), styles);

    return null;
  },
  insets: ({ ref }) => {
    const node = nodeOf(ref);

    return node ? insetsOf(node) : {};
  },
  snaps: ({ ref, values }) => {
    if (ref.at === UNSTAMPED) throw new Error("only a stamped element can be lined up");
    const node = nodeOf(ref);

    return node ? snapsOf(node, slot(ref.at), values) : {};
  },
  carry: ({ ref, places }) => {
    carry(ref?.at, places);

    return null;
  },
  landing: (point) => landingAt(point),
  endPreview: async ({ id, ref, landing }) => {
    await endPreview(id, () => nodeOf(ref), landing);
    tell("changed", null);

    return null;
  },
  pseudo: ({ ref, states }) => {
    force(ref && (nodeOf(ref) ?? null), states);

    return null;
  },
  animations: () => animationsOf(refOf),
  scrub: ({ index, time }) => {
    scrub(index, time);

    return null;
  },
  playback: ({ paused }) => {
    playback(paused);

    return null;
  },
  still: ({ on }) => {
    setStill(on);

    return null;
  },
};

async function answer(event: MessageEvent) {
  if (event.source !== parent || event.origin !== canvas || !isCall(event.data)) return;

  const { id, method, params } = event.data as Call;
  const handler = METHODS[method] as ((params: unknown) => unknown) | undefined;

  try {
    if (!handler) throw new Error(`no method "${method}"`);
    const result = await handler(params);
    parent.postMessage({ channel: CHANNEL, id, result }, canvas);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    parent.postMessage({ channel: CHANNEL, id, error: message }, canvas);
  }
}

// In the canvas a click selects, so the page's own handlers must not see it.
// While recording, the page acts as it does for a visitor.
const SWALLOWED = ["mousedown", "pointerdown", "submit", "dblclick"];

const isMiddle = (event: Event) => (event as MouseEvent).button === 1;

// The middle button pans the canvas wherever it is pressed, as in every editor.
// Screen coordinates ignore the scale the canvas draws the frame at. It reads
// pointer events: `swallow` cancels `pointerdown`, which suppresses the mouse
// events that follow it.
function panWithMiddle() {
  let last: { x: number; y: number } | undefined;

  document.addEventListener(
    "pointerdown",
    (event) => {
      if (event.button === 1) last = { x: event.screenX, y: event.screenY };
    },
    true,
  );
  document.addEventListener("pointermove", (event) => {
    if (!last) return;
    if (!(event.buttons & 4)) {
      last = undefined;
      return;
    }

    tell("pan", { dx: event.screenX - last.x, dy: event.screenY - last.y });
    last = { x: event.screenX, y: event.screenY };
  });
  document.addEventListener("pointerup", () => (last = undefined));
}

// An event a script of the page dispatched, as a carousel clicks its own arrow,
// is the page at work and not the person at the canvas.
function swallow(event: Event) {
  if (!event.isTrusted || (recording.on && !isMiddle(event))) return;
  event.preventDefault();
  event.stopPropagation();
}

// The keys the canvas acts on for as long as they are down.
const HELD = [" ", "Alt"];

// A key in a framed page belongs to the canvas, so the canvas hears it and the
// page does not act on the keys the canvas uses: space scrolls, ctrl+d
// bookmarks, alt opens the browser's menu.
function key(event: KeyboardEvent) {
  const { key, shiftKey, ctrlKey, metaKey, altKey } = event;
  tell("key", { type: event.type as "keydown" | "keyup", key, shiftKey, ctrlKey, metaKey, altKey });

  const command = ctrlKey || metaKey;
  const lower = key.toLowerCase();
  const held = HELD.includes(key);
  if (held || (command && (lower === "z" || lower === "d"))) event.preventDefault();
}

// A page that loses the focus never hears a held key come up.
function releaseKeys() {
  const none = { shiftKey: false, ctrlKey: false, metaKey: false, altKey: false };
  for (const key of HELD) tell("key", { type: "keyup", key, ...none });
}

function wire() {
  addEventListener("message", (event) => void answer(event));

  // The versions are set before the browser paints, so no frame flashes the
  // original.
  const watch = new MutationObserver(() => {
    drawn.clear();
    variations.refresh();
    notify();
  });
  // The nodes and their classes, and the stylesheets a hot update swaps.
  watch.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: [ATTRIBUTE, VARIATION, VERSION, "class", "style", "hidden"],
  });
  watch.observe(document.head ?? document.documentElement, { characterData: true, subtree: true });

  document.addEventListener("mousemove", (event) =>
    tell("hover", event.target instanceof Element ? refOf(event.target) : null),
  );
  document.addEventListener("mouseleave", () => tell("hover", null));

  document.addEventListener(
    "click",
    (event) => {
      if (!event.isTrusted || recording.on) return;
      swallow(event);
      const ref = event.target instanceof Element ? refOf(event.target) : null;
      tell("select", { ref, add: event.shiftKey });
    },
    true,
  );
  for (const type of SWALLOWED) document.addEventListener(type, swallow, true);

  document.addEventListener("keydown", key);
  document.addEventListener("keyup", key);
  addEventListener("blur", releaseKeys);

  panWithMiddle();

  // A plain wheel scrolls the page. A pinch, or ctrl and wheel, zooms the canvas.
  document.addEventListener(
    "wheel",
    (event) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      tell("wheel", { x: event.clientX, y: event.clientY, deltaY: event.deltaY });
    },
    { passive: false },
  );
}

// A hot reload rewrites many nodes at once; one notice per animation frame is
// enough.
let pending = false;

function notify() {
  if (pending) return;
  pending = true;

  nextFrame(() => {
    pending = false;
    refreshForced();
    tell("changed", null);
  });
}

function loadOverrides() {
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = OVERRIDES;
  document.head.append(link);
}

if (parent !== window) {
  wireStill();
  wire();
  loadOverrides();
  tell("ready", null);
  variations.refresh();
  notify();
}
