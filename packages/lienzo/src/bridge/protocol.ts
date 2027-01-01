// What the canvas and the bridge in a framed page say to each other, by
// `postMessage`. The page may sit on another origin than the canvas, so the
// canvas never reads the page's document: it asks the bridge.

import type { Step } from "../step.ts";
import type { PageRequests, PageTheme, PlacesData, ShownVersion } from "../protocol.ts";

export const CHANNEL = "lienzo";

// One node of the page: the element's stamped location, and which of the nodes
// that element draws.
export type Ref = { at: string; index: number };

// A node's box in the page's viewport, in px, and its tag.
export type Box = { x: number; y: number; width: number; height: number; tag: string };

// The space between two items of the selected flex or grid container, or
// between two of its lines. `row-gap` sets a row, `column-gap` a column.
export type Gap = {
  side: "row" | "column";
  x: number;
  y: number;
  width: number;
  height: number;
};

// A line that shows what a drag lines up. It has no width or no height.
export type Guide = { x: number; y: number; width: number; height: number };

export type Rect = { x: number; y: number; width: number; height: number };

// Where a dragged element would go: what `element.move` takes, and the line to
// draw there, or the box of the element it would go into.
export type Landing = { to: string; place: "before" | "after" | "inside"; mark: Rect };

// A node that is almost like what is around it. `fix` is the style that makes it
// agree, where one value does. `count` is how many nodes of its element are so.
export type Finding = {
  rule: "height" | "line" | "gap" | "corner" | "capitals" | "size" | "radius";
  ref: Ref;
  text: string;
  count: number;
  fix?: { property: string; value: string };
};

// What `frame.review` returns.
export type ReviewData = (Ref & Omit<Finding, "ref">)[];

// `others` are the boxes of the other selected nodes, and `alike` of the ones an
// edit of the selected one also changes. `marks` are those of the
// nodes with a note or an agent at work, of the ones this page draws. `scroll`
// is how far the page was scrolled then.
export type Boxes = {
  scroll: { x: number; y: number };
  hover: Box | null;
  selected: Box | null;
  others: Box[];
  alike: Box[];
  marks: { ref: Ref; box: Box }[];
  gaps: Gap[];
  guides: Guide[];
};

// A stamped node, what it says by itself, and the stamped nodes nearest below
// it.
export type PageLayer = Named & { children: PageLayer[] };
export type Named = { ref: Ref; tag: string; text: string };

// A component's tag that drew a node. `at` is its id, or its location when the
// page only knows that.
export type Usage = { at: string };

// A node's own rules, and those of the `::before` and `::after` drawn in it.
export type Applied<T> = { own: T[]; generated: T[] };

// A stylesheet with rules the browser applies to a node, as `rule.find` takes
// it: its text, the offset each of those rules starts at, and the file it was
// served from, when the page names it.
export type Matched = { css: string; offsets: Applied<number>; from?: string };

export const FORCED_STATES = ["hover", "focus", "focus-visible", "active"] as const;
export type ForcedState = (typeof FORCED_STATES)[number] | "focus-within";

// One animation of the page. `scrub` takes its `id`, which it keeps while others
// come and go. Times are in ms. `endsIn` is null when it does not end by itself.
export type AnimationInfo = {
  id: number;
  name: string;
  kind: "css-animation" | "css-transition" | "script";
  target: Ref | null;
  duration: number;
  delay: number;
  iterations: number;
  time: number;
  endsIn: number | null;
  paused: boolean;
};

// An element with versions to choose from, as the page holds it, and the one it
// shows now.
export type PageVariation = {
  name: string;
  versions: { name: string; ref: Ref }[];
  shown: string;
};

// A key the page heard, as much of it as a shortcut reads.
export type Key = {
  type: "keydown" | "keyup";
  key: string;
  code: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
};

export type Insets = Partial<Record<"top" | "right" | "bottom" | "left", number>>;

// What decides a width or a height: a length, what the node holds, or the room
// its parent has.
export type Sizing = "fixed" | "hug" | "fill";

// The one that holds now, none when the page says something else, as `50%`, and
// the styles to write for each.
export type SizingOf = { now: Sizing | null; ways: Record<Sizing, Record<string, string>> };

// A new element, and the styles that lay out what it holds.
export type Arranged = { tag: string; style: Record<string, string> };

// What the canvas asks. `track` names the nodes whose boxes the bridge reports
// as they move.
export type Methods = {
  count: { params: { at: string }; result: number };
  layers: { params: Record<string, never>; result: PageLayer[] };
  nodeAt: { params: { x: number; y: number }; result: Ref | null };
  // The elements at the point, the topmost first.
  stack: { params: { x: number; y: number }; result: Named[] };
  // The stamped elements that an area touches, all at one level of the page.
  touched: { params: Rect; result: { ref: Ref; box: Box }[] };
  // The stamped element that holds a part of the page, and the part from its
  // top left corner.
  holder: { params: Rect; result: { ref: Ref; area: Rect } | null };
  // The stamped elements that such a part covers.
  covered: { params: { ref: Ref; area: Rect }; result: Ref[] };
  computed: {
    params: { ref: Ref; properties: string[] };
    result: Record<string, string> | null;
  };
  matched: { params: { ref: Ref }; result: Matched[] | null };
  // The text the node shows outside other elements, one string a text node.
  texts: { params: { ref: Ref }; result: string[] };
  // The components around the node, the nearest first.
  components: { params: { ref: Ref }; result: Usage[] };
  track: {
    params: {
      hover: Ref | null;
      selected: Ref | null;
      others: Ref[];
      alike: Ref[];
      marks: Ref[];
    };
    result: null;
  };
  // The chords the canvas acts on now, as `chordOf` writes them. The page does
  // nothing of its own on them.
  keys: { params: { chords: string[] }; result: null };
  // The requests for data the page made, once those on their way are answered.
  requests: { params: Record<string, never>; result: PageRequests };
  // The addresses on the page's own site that it links to.
  links: { params: Record<string, never>; result: string[] };
  // The one of them that a click on the node would open.
  linkAt: { params: { ref: Ref }; result: string | null };
  // The stamped elements that do the same job as the node and look like it, one
  // for each place in the source.
  alike: { params: { ref: Ref }; result: Ref[] };
  // What the page gets almost right, as it is laid out now.
  review: { params: Record<string, never>; result: Finding[] };
  // Scrolls the page until the node shows, and says where it is then.
  reveal: { params: { ref: Ref }; result: Box | null };
  // While on, the page acts on clicks and keys as it does for a visitor, and
  // tells each one as a `step` instead of selecting what was clicked.
  record: { params: { on: boolean }; result: null };
  // Hides or shows every node a stamped element draws. Only the page's look
  // changes: the source and the layout stay.
  hide: { params: { at: string; hidden: boolean }; result: null };
  // Shows this version of its variation, and the original of every other one.
  // `reveal` scrolls to it once the page holds it.
  show: { params: { version: ShownVersion | null; reveal: boolean }; result: null };
  // Shows the page in a theme, or in its own again. Only the open page changes.
  theme: { params: { theme: PageTheme | null }; result: null };
  // The sides to change to move the node. Empty when it cannot move freely.
  insets: { params: { ref: Ref }; result: Insets };
  // For each property, given what it is now in px, the values that line the node
  // up with its siblings or its parent.
  snaps: {
    params: { ref: Ref; values: Record<string, number> };
    result: Record<string, number[]>;
  };
  // How the node gets its size. None for one that takes no size.
  sizing: { params: { ref: Ref }; result: Record<"width" | "height", SizingOf> | null };
  // The container that would hold the nodes as they lie now.
  arranged: { params: { refs: Ref[] }; result: Arranged | null };
  // Where the nodes, or copies of them, would land if they were let go at the
  // point.
  landing: { params: { x: number; y: number; copies: boolean }; result: Landing | null };
  // Names the elements that `landing` answers for, none for a new one, and the
  // places they can go to.
  carry: { params: { at: string[]; places: PlacesData }; result: null };
  // Shows the styles on every node of the stamped elements before the source has
  // them. The same `id` replaces what it showed; others stay, the latest on top.
  preview: { params: { id: number; at: string[]; styles: Record<string, string> }; result: null };
  // Ends it at once, or, landing, when the page shows the value by itself.
  endPreview: { params: { id: number; ref: Ref; landing: boolean }; result: null };
  // Opens the node's own text to be typed over, as a double click does.
  write: { params: { ref: Ref }; result: null };
  // Answers `writing`: the source took the text, or the page says the old one
  // again.
  endWriting: { params: { id: number; keep: boolean }; result: null };
  pseudo: { params: { ref: Ref | null; states: ForcedState[] }; result: null };
  animations: { params: Record<string, never>; result: AnimationInfo[] };
  scrub: { params: { id: number; time: number }; result: null };
  playback: { params: { paused: boolean }; result: null };
  // While on, the page holds its last picture: its endless animations stop, and
  // its scripts get one animation frame a second.
  still: { params: { on: boolean }; result: null };
  // While on, the page tells where the pointer is, for the other people at the
  // canvas.
  point: { params: { on: boolean }; result: null };
};

// What the page tells the canvas without being asked.
export type Events = {
  // The page hears the canvas, and may be empty still.
  ready: null;
  // It shows something, so a question about what it holds has an answer.
  drawn: null;
  changed: null;
  // Told once the page is ready, and each time they change.
  variations: PageVariation[];
  hover: Ref | null;
  // The element under the pointer and how far across and down its box, from 0
  // to 1.
  pointer: { ref: Ref; x: number; y: number } | null;
  // `add` when Shift was held.
  select: { ref: Ref | null; add: boolean };
  // The primary button held and moved. `path` is the element the press was on
  // and those around it, the innermost first. `add` when Shift was held at the
  // press, `freely` while Ctrl or ⌘ is, `copies` while Alt is.
  drag:
    | { phase: "start"; x: number; y: number; path: Ref[]; add: boolean }
    | { phase: "move"; x: number; y: number; freely: boolean; copies: boolean }
    | { phase: "end"; copies: boolean }
    | { phase: "cancel" };
  // The right button, or the key for it.
  menu: { x: number; y: number };
  // A text of the node is open to be typed over. `wrote` ends it, with the new
  // text or with none when it stays as it was.
  writing: { id: number; ref: Ref; text: string };
  wrote: { id: number; text: string | null };
  step: Step;
  boxes: Boxes;
  // How far the page is scrolled, told as it loads and as it scrolls.
  scroll: { x: number; y: number };
  key: Key;
  wheel: { x: number; y: number; deltaY: number };
  // A file from outside the browser came over the page.
  files: null;
  // How far the middle button dragged since the last notice, in screen px.
  pan: { dx: number; dy: number };
  // The flow it plays found no element for a step, counted from 1.
  stopped: { step: number };
  // Something went wrong on the page at this path.
  problem: { text: string; path: string };
};

export type Call = {
  channel: typeof CHANNEL;
  id: number;
  method: keyof Methods;
  params: unknown;
};

export type Reply = {
  channel: typeof CHANNEL;
  id: number;
  result?: unknown;
  error?: string;
};

export type Notice = {
  channel: typeof CHANNEL;
  event: keyof Events;
  data: unknown;
};

export function isCall(value: unknown): value is Call {
  const call = value as Call | null;

  return call?.channel === CHANNEL && typeof call.id === "number" && "method" in call;
}

export function isReply(value: unknown): value is Reply {
  const reply = value as Reply | null;

  return reply?.channel === CHANNEL && typeof reply.id === "number" && !("method" in reply);
}

export function isNotice(value: unknown): value is Notice {
  const notice = value as Notice | null;

  return notice?.channel === CHANNEL && typeof notice.event === "string";
}
