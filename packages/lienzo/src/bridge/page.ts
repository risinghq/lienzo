import { ATTRIBUTE, EARLY, HAS_BRIDGE, VARIATION, VERSION } from "../protocol.ts";
import { alikeTo } from "./alike.ts";
import { arrangedAs } from "./arranged.ts";
import { coveredBy, holderOf, touchedBy } from "./area.ts";
import { chordOf } from "./chord.ts";
import { componentsOf, drawnBy } from "./components.ts";
import { computedOf } from "./computed.ts";
import { requestsOf, wireData } from "./data.ts";
import { dragsIn } from "./drag.ts";
import { keepFocusOut } from "./focus.ts";
import { gapsOf } from "./gaps.ts";
import { elementAt } from "./hit.ts";
import { insetsOf } from "./insets.ts";
import { carry, landingAt } from "./landing.ts";
import { linkAt, linksOf } from "./links.ts";
import { matchedBy } from "./matched.ts";
import { serverDrawn } from "./next.ts";
import { pointerIn } from "./pointer.ts";
import { endPreview, isPreviewing, preview } from "./preview.ts";
import { whenDrawn } from "./drawn.ts";
import { playFlow } from "./play.ts";
import { windowState } from "./window-state.ts";
import { hearProblems } from "./problems.ts";
import { record } from "./record.ts";
import { reveal } from "./reveal.ts";
import { reviewOf } from "./review.ts";
import { sizingsOf } from "./sizing.ts";
import { guidesOf, snapsOf } from "./snap.ts";
import { animationsOf, force, playback, refreshForced, scrub } from "./state.ts";
import { nextFrame, setStill, wireStill } from "./still.ts";
import { themeIn } from "./theme.ts";
import { variationsIn } from "./variations.ts";
import { writingIn } from "./writing.ts";
import {
  CHANNEL,
  isCall,
  type Box,
  type Boxes,
  type Call,
  type Events,
  type Matched,
  type Methods,
  type Named,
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
  const held = drawn.get(at);
  if (held) return held;

  const nodes = domNodes();
  const marked = drawnBy(at, nodes);
  const found = marked.length > 0 ? marked : serverDrawn(at, nodes, () => drawn.delete(at));
  drawn.set(at, found);

  return found;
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

function refAt(point: { x: number; y: number }): Ref | null {
  const node = elementAt(point);

  return node && refOf(node);
}

const isStamped = () => document.body.querySelector(`[${ATTRIBUTE}]`) !== null;

// The stamped element at the point and the ones around it.
function pathAt(point: { x: number; y: number }): Ref[] {
  const path: Ref[] = [];
  let node = elementAt(point)?.closest(`[${ATTRIBUTE}]`);
  while (node) {
    path.push(refOf(node)!);
    node = node.parentElement?.closest(`[${ATTRIBUTE}]`);
  }

  return path;
}

// A menu lists them, and past these a person would use the layers.
const MOST_STACKED = 8;

function stackAt(point: { x: number; y: number }): Named[] {
  const top = elementAt(point);
  if (!top) return [];

  const nodes = [top, ...document.elementsFromPoint(point.x, point.y)].flatMap((node) =>
    isStamped() ? (node.closest(`[${ATTRIBUTE}]`) ?? []) : node,
  );

  return [...new Set(nodes)].slice(0, MOST_STACKED).flatMap((node) => {
    const ref = refOf(node);
    return ref ? { ref, tag: node.localName, text: wordsOf(node) } : [];
  });
}

// A page the source stamps shows its stamped nodes. A page with none shows
// every element, so a person can still pick and read one.
function layers(): PageLayer[] {
  return isStamped() ? stampedLayers() : domLayers();
}

const HIDDEN_TAGS = new Set(["script", "style", "link", "meta", "noscript", "template"]);
const MAX_DOM_LAYERS = 3000;

// What tells a node from its siblings: its own words, not those of the nodes
// in it, or the name it gives itself.
function wordsOf(node: Element): string {
  const own = [...node.childNodes]
    .filter((child) => child.nodeType === Node.TEXT_NODE)
    .map((child) => child.textContent)
    .join(" ");
  const name = node.getAttribute("alt") ?? node.getAttribute("aria-label") ?? "";
  const words = (own.trim() || name).replace(/\s+/g, " ").trim();

  return words;
}

function layerOf(node: Element, ref: Ref): PageLayer {
  return { ref, tag: node.localName, text: wordsOf(node), children: [] };
}

function domLayers(): PageLayer[] {
  const roots: PageLayer[] = [];
  const built = new Map<Element, PageLayer>();

  domNodes()
    .slice(0, MAX_DOM_LAYERS)
    .forEach((node, index) => {
      if (HIDDEN_TAGS.has(node.localName)) return;

      const layer = layerOf(node, { at: UNSTAMPED, index });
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

    const layer = layerOf(node, { at, index });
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

  return Object.fromEntries(properties.map((name) => [name, computedOf(node, name)]));
}

async function matched(ref: Ref): Promise<Matched[] | null> {
  const node = nodeOf(ref);

  return node ? await matchedBy(node) : null;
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
let tracked: Methods["track"]["params"] = {
  hover: null,
  selected: null,
  others: [],
  alike: [],
  marks: [],
};
let last: string | null = null;
let measuring = false;

function measure() {
  const selected = tracked.selected && nodeOf(tracked.selected);
  const now: Boxes = {
    scroll: { x: window.scrollX, y: window.scrollY },
    hover: boxOf(tracked.hover && nodeOf(tracked.hover)),
    selected: boxOf(selected),
    others: tracked.others.flatMap((ref) => boxOf(nodeOf(ref)) ?? []),
    alike: tracked.alike.flatMap((ref) => boxOf(nodeOf(ref)) ?? []),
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
const writing = writingIn({
  began: (id, text, parent) => tell("writing", { id, ref: refOf(parent)!, text }),
  ended: (id, text) => tell("wrote", { id, text }),
});

const point = pointerIn({ refOf, boxOf, tell: (pointer) => tell("pointer", pointer) });

const METHODS: { [K in keyof Methods]: (params: Methods[K]["params"]) => unknown } = {
  record: ({ on }) => {
    recording.set(on);

    return null;
  },
  count: ({ at }) => nodesOf(at).length,
  layers: () => layers(),
  nodeAt: (point) => refAt(point),
  stack: (point) => stackAt(point),
  touched: (area) => touchedBy(area).map((node) => ({ ref: refOf(node)!, box: boxOf(node)! })),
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
  requests: () => requestsOf(),
  links: () => linksOf(),
  linkAt: ({ ref }) => {
    const node = nodeOf(ref);

    return node ? linkAt(node) : null;
  },
  alike: ({ ref }) => {
    const node = nodeOf(ref);
    if (!node || ref.at === UNSTAMPED) return [];

    const byPlace = new Map<string, Ref>();
    for (const found of alikeTo(node)) {
      const at = found.getAttribute(ATTRIBUTE);
      if (at && at !== ref.at && !byPlace.has(at)) byPlace.set(at, refOf(found)!);
    }

    return [...byPlace.values()];
  },
  review: () => reviewOf(refOf),
  reveal: ({ ref }) => {
    const node = nodeOf(ref);
    if (node) reveal(node);

    return boxOf(node);
  },
  keys: ({ chords }) => {
    taken = chords;

    return null;
  },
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
  sizing: ({ ref }) => {
    const node = nodeOf(ref);

    return node ? sizingsOf(node) : null;
  },
  arranged: ({ refs }) => arrangedAs(refs.flatMap((ref) => nodeOf(ref) ?? [])),
  carry: ({ at, places }) => {
    carry(at, places);

    return null;
  },
  landing: ({ copies, ...point }) => landingAt(point, copies),
  endPreview: async ({ id, ref, landing }) => {
    await endPreview(id, () => nodeOf(ref), landing);
    tell("changed", null);

    return null;
  },
  write: ({ ref }) => {
    const node = nodeOf(ref);
    if (node && !recording.on) writing.startIn(node);

    return null;
  },
  endWriting: ({ id, keep }) => {
    writing.settle(id, keep);

    return null;
  },
  pseudo: ({ ref, states }) => {
    force(ref && (nodeOf(ref) ?? null), states);

    return null;
  },
  animations: () => animationsOf(refOf),
  scrub: ({ id, time }) => {
    scrub(id, time);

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
  point,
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

// In the canvas a click selects, so the page's own handlers must not see it,
// and the browser drags no image and selects no words. While recording, the
// page acts as it does for a visitor.
const SWALLOWED = [
  "mousedown",
  "pointerdown",
  "submit",
  "dblclick",
  "auxclick",
  "dragstart",
  "selectstart",
];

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
  event.stopPropagation();
  // The browser places the caret, and selects words.
  if (writing.holds(event) && !isMiddle(event)) return;

  event.preventDefault();
  if (event.type === "pointerdown") writing.end();
}

// In a text being typed the browser's own menu has the spelling and the paste.
function openMenu(event: MouseEvent) {
  if (!event.isTrusted || recording.on || writing.holds(event)) return;

  event.preventDefault();
  event.stopPropagation();
  tell("menu", { x: event.clientX, y: event.clientY });
}

function writeAt(event: MouseEvent) {
  if (!event.isTrusted || recording.on || writing.holds(event)) return;

  const point = { x: event.clientX, y: event.clientY };
  const node = elementAt(point);
  if (node) writing.startAt(node, point);
}

// The keys the canvas acts on for as long as they are down.
const HELD = [" ", "Alt"];

// The chords the canvas acts on now.
let taken: string[] = [];

// A key in a framed page belongs to the canvas, so the canvas hears it and the
// page does not: ctrl+k opens the search of many a page. On the ones the canvas
// acts on, the browser does nothing either: space scrolls and ctrl+d bookmarks.
// While recording, the keys are a visitor's.
function key(event: KeyboardEvent) {
  if (!event.isTrusted || recording.on) return;
  if (writing.on) return writing.key(event);

  const { key, code, shiftKey, ctrlKey, metaKey, altKey } = event;
  const pressed = { key, code, shiftKey, ctrlKey, metaKey, altKey };
  tell("key", { type: event.type as "keydown" | "keyup", ...pressed });

  event.stopPropagation();
  if (HELD.includes(key) || taken.includes(chordOf(pressed))) event.preventDefault();
}

// A page that loses the focus never hears a held key come up.
function releaseKeys() {
  const none = { code: "", shiftKey: false, ctrlKey: false, metaKey: false, altKey: false };
  for (const key of HELD) tell("key", { type: "keyup", key, ...none });
}

function wire() {
  addEventListener("message", (event) => void answer(event));

  // The versions are set before the browser paints, so no frame flashes the
  // original.
  const watch = new MutationObserver(() => {
    writing.check();
    // While a text is typed, its node is empty. Ending it is a change too.
    if (writing.on) return;

    drawn.clear();
    variations.refresh();
    notify();
  });
  // The nodes, their words and their classes, and the stylesheets a hot update
  // swaps.
  watch.observe(document.documentElement, {
    childList: true,
    characterData: true,
    subtree: true,
    attributes: true,
    attributeFilter: [ATTRIBUTE, VARIATION, VERSION, "class", "style", "hidden"],
  });

  document.addEventListener("mousemove", (event) =>
    tell("hover", refAt({ x: event.clientX, y: event.clientY })),
  );
  document.addEventListener("mouseleave", () => tell("hover", null));

  // Before the presses are swallowed, which ends the text being typed.
  const drags = dragsIn(
    (drag) => tell("drag", drag),
    (event) => event.isTrusted && !recording.on && !writing.holds(event) && isStamped(),
    pathAt,
  );

  document.addEventListener("contextmenu", openMenu, true);
  document.addEventListener(
    "click",
    (event) => {
      if (!event.isTrusted || recording.on) return;
      event.preventDefault();
      event.stopPropagation();
      if (writing.holds(event) || drags.wasDrag) return;

      const ref = refAt({ x: event.clientX, y: event.clientY });
      tell("select", { ref, add: event.shiftKey });
    },
    true,
  );
  for (const type of SWALLOWED) document.addEventListener(type, swallow, true);
  document.addEventListener("dblclick", writeAt, true);

  document.addEventListener("keydown", key, true);
  document.addEventListener("keyup", key, true);
  addEventListener("blur", releaseKeys);

  panWithMiddle();
  document.addEventListener("dragenter", (event) => {
    if (event.isTrusted && !recording.on && event.dataTransfer?.types.includes("Files")) {
      tell("files", null);
    }
  });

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

function tellScroll() {
  tell("scroll", { x: window.scrollX, y: window.scrollY });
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

// A scrollbar takes width from the page, and a frame is as wide as it says.
function hideScrollbars() {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync("html { scrollbar-width: none }");
  document.adoptedStyleSheets.push(sheet);
}

Object.defineProperty(window, HAS_BRIDGE, { value: true, configurable: true });
if (document.currentScript?.hasAttribute(EARLY)) document.currentScript.remove();

// A page drawn for a picture is in no frame, and can be in a state too.
if (parent !== window || windowState()) wireData();

if (parent !== window) {
  keepFocusOut();
  wireStill();
  wire();
  hideScrollbars();
  tell("ready", null);
  hearProblems((text) => tell("problem", { text, path: location.pathname }));
  tellScroll();
  window.addEventListener("scroll", tellScroll, { passive: true });
  whenDrawn(() => tell("drawn", null));
  variations.refresh();
  notify();
}

void playFlow((step) => {
  if (parent !== window) tell("stopped", { step });
});
