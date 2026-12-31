import { createMemo } from "solid-js";
import { isDrawing, setIsDrawing, stopDrawing } from "./area.ts";
import { copySelected, cutSelected, hasCopy, paste } from "./clipboard.ts";
import { setIsDesigning } from "./design.ts";
import { cancelDrag, isDragging } from "./drag.ts";
import {
  apply,
  naming,
  duplicateSelected,
  removeSelected,
  stepBack,
  stepForward,
} from "./edits.ts";
import { enter, toParent, toSibling } from "./family.ts";
import { enterFrame, saveFramePicture } from "./frame-actions.ts";
import { cancelFrameDrag, isFrameDragging } from "./frame-drag.ts";
import {
  duplicateFrames,
  frames,
  nudgeFrames,
  removeSelectedFrames,
  tidyFrames,
} from "./frames.ts";
import { addGuide, hasGuides, removeGuides } from "./guides.ts";
import { setIsSearchingLayers } from "./layers.ts";
import { copyStyle, hasStyle, pasteStyle } from "./look.ts";
import { cancelMoving, moving } from "./moving.ts";
import { setNotice } from "./notice.ts";
import { linkedPage, openLink } from "./open-page.ts";
import { setIsFinding } from "./palette.ts";
import { setIsBare, setIsOpen, setPanel, type PanelId } from "./panel.ts";
import { recording } from "./recorder.ts";
import { addresses, isGone, selected, selectedFrames, setSelected } from "./selection.ts";
import { hasRulers, showRulers } from "./rulers.ts";
import { source } from "./source.ts";
import { canOpenStates, openSelectedStates } from "./states.ts";
import { backToNow, shown } from "./steps.ts";
import { cancelSweep, sweep } from "./sweep.ts";
import { fit, fitSelection, zoomBy, zoomTo } from "./view.ts";
import { wrapSelected } from "./wrapping.ts";

export type Group = "Selection" | "Edit" | "View" | "Panels";

// Something the canvas does when asked. The keyboard, the tooltips, the list of
// keys and the command list all read it from here.
export type Action = {
  label: string;
  group: Group;
  // As `chordOf` writes them. The first one is shown.
  keys?: string[];
  // Whether it would do something now.
  can?(): boolean;
  run(): unknown;
};

const ZOOM_STEP = 1.25;

const hasElement = () => Boolean(selected()?.at);
const hasFrames = () => selectedFrames().length > 0;
const hasSelection = () => selected() !== undefined || hasFrames();

// In a page that records, its keys are a visitor's.
const canDraw = () => recording() === undefined;

function leave() {
  if (shown() !== undefined) backToNow();
  else if (sweep()) cancelSweep();
  else if (isFrameDragging()) cancelFrameDrag();
  else if (isDrawing()) stopDrawing();
  else if (moving()) cancelMoving();
  else if (isDragging()) void cancelDrag();
  else setSelected(undefined);
}

const move = (place: "earlier" | "later") =>
  apply("element.move", { ...naming(addresses()), place });

function toggleBare() {
  const isNowBare = setIsBare((bare) => !bare);
  setNotice(isNowBare ? `${keysOf("bare")} brings the panels back.` : undefined);
}

const opens = (id: PanelId, label: string): Action => ({
  label,
  group: "Panels",
  run() {
    setIsBare(false);
    setPanel(id);
  },
});

const nudge = (label: string, key: string, dx: number, dy: number, step = 1): Action => ({
  label,
  group: "Selection",
  keys: [step === 1 ? key : `Shift+${key}`],
  can: hasFrames,
  run: () => nudgeFrames(dx * step, dy * step),
});

export const ACTIONS = {
  parent: {
    label: "Select the parent",
    group: "Selection",
    keys: ["Shift+Enter"],
    can: () => selected() !== undefined,
    run: toParent,
  },
  child: {
    label: "Select the first child, or write the text",
    group: "Selection",
    keys: ["Enter"],
    can: () => selected() !== undefined,
    run: enter,
  },
  page: {
    label: "Select the frame's page",
    group: "Selection",
    keys: ["Enter"],
    can: hasFrames,
    run: enterFrame,
  },
  openLink: {
    label: "Open the linked page",
    group: "Selection",
    can: () => linkedPage() !== undefined,
    run: openLink,
  },
  next: {
    label: "Select the next sibling",
    group: "Selection",
    keys: ["Tab"],
    can: () => selected() !== undefined,
    run: () => toSibling(1),
  },
  previous: {
    label: "Select the previous sibling",
    group: "Selection",
    keys: ["Shift+Tab"],
    can: () => selected() !== undefined,
    run: () => toSibling(-1),
  },
  leave: {
    label: "Clear the selection",
    group: "Selection",
    keys: ["Escape"],
    can: () =>
      shown() !== undefined ||
      sweep() !== undefined ||
      isDrawing() ||
      moving() !== undefined ||
      isDragging() ||
      isFrameDragging() ||
      hasSelection() ||
      isGone(),
    run: leave,
  },

  undo: { label: "Undo", group: "Edit", keys: ["Ctrl+Z"], run: stepBack },
  redo: { label: "Redo", group: "Edit", keys: ["Ctrl+Shift+Z", "Ctrl+Y"], run: stepForward },
  copy: { label: "Copy", group: "Edit", keys: ["Ctrl+C"], can: hasElement, run: copySelected },
  cut: { label: "Cut", group: "Edit", keys: ["Ctrl+X"], can: hasElement, run: cutSelected },
  paste: {
    label: "Paste after the selection",
    group: "Edit",
    keys: ["Ctrl+V"],
    can: hasCopy,
    run: () => paste("after"),
  },
  pasteInside: {
    label: "Paste inside the selection",
    group: "Edit",
    keys: ["Ctrl+Shift+V"],
    can: hasCopy,
    run: () => paste("inside"),
  },
  copyStyle: {
    label: "Copy the style",
    group: "Edit",
    keys: ["Ctrl+Alt+C"],
    can: hasElement,
    run: copyStyle,
  },
  pasteStyle: {
    label: "Paste the style",
    group: "Edit",
    keys: ["Ctrl+Alt+V"],
    can: () => hasStyle() && hasElement(),
    run: pasteStyle,
  },
  duplicate: {
    label: "Duplicate",
    group: "Edit",
    keys: ["Ctrl+D"],
    can: () => hasElement() || hasFrames(),
    run: () => (hasFrames() ? duplicateFrames() : duplicateSelected()),
  },
  remove: {
    label: "Delete",
    group: "Edit",
    keys: ["Delete", "Backspace"],
    can: () => hasElement() || hasFrames(),
    run: () => (hasFrames() ? removeSelectedFrames() : removeSelected()),
  },
  earlier: {
    label: "Move before the previous sibling",
    group: "Edit",
    keys: ["Alt+ArrowUp"],
    can: hasElement,
    run: () => move("earlier"),
  },
  later: {
    label: "Move after the next sibling",
    group: "Edit",
    keys: ["Alt+ArrowDown"],
    can: hasElement,
    run: () => move("later"),
  },
  wrap: {
    label: "Wrap in a layout",
    group: "Edit",
    keys: ["Shift+A"],
    can: hasElement,
    run: wrapSelected,
  },
  draw: {
    label: "Ask for a change in an area",
    group: "Edit",
    keys: ["A"],
    can: canDraw,
    run: () => setIsDrawing(true),
  },

  fit: { label: "Zoom to fit every frame", group: "View", keys: ["Shift+1"], run: fit },
  tidy: { label: "Tidy frames", group: "View", can: () => frames.length > 0, run: tidyFrames },
  states: {
    label: "Open every state of the page",
    group: "View",
    can: () => source === "live" && canOpenStates(),
    run: openSelectedStates,
  },
  saveFrame: {
    label: "Save a picture of the frame (PNG)",
    group: "View",
    can: () => source === "live" && selectedFrames().length === 1,
    run: saveFramePicture,
  },
  frameLeft: nudge("Move frames left 1 px", "ArrowLeft", -1, 0),
  frameRight: nudge("Move frames right 1 px", "ArrowRight", 1, 0),
  frameUp: nudge("Move frames up 1 px", "ArrowUp", 0, -1),
  frameDown: nudge("Move frames down 1 px", "ArrowDown", 0, 1),
  frameLeftFar: nudge("Move frames left 10 px", "ArrowLeft", -1, 0, 10),
  frameRightFar: nudge("Move frames right 10 px", "ArrowRight", 1, 0, 10),
  frameUpFar: nudge("Move frames up 10 px", "ArrowUp", 0, -1, 10),
  frameDownFar: nudge("Move frames down 10 px", "ArrowDown", 0, 1, 10),
  fitSelection: {
    label: "Zoom to the selection",
    group: "View",
    keys: ["Shift+2"],
    can: hasSelection,
    run: fitSelection,
  },
  actualSize: {
    label: "Zoom to 100%",
    group: "View",
    keys: ["Shift+0", "Ctrl+0"],
    run: () => zoomTo(1),
  },
  zoomIn: {
    label: "Zoom in",
    group: "View",
    keys: ["Ctrl++", "Ctrl+="],
    run: () => zoomBy(ZOOM_STEP),
  },
  zoomOut: {
    label: "Zoom out",
    group: "View",
    keys: ["Ctrl+-"],
    run: () => zoomBy(1 / ZOOM_STEP),
  },
  rulers: {
    label: "Show or hide the rulers and guides",
    group: "View",
    keys: ["Shift+R"],
    run: () => showRulers(!hasRulers()),
  },
  guideDown: { label: "Add a vertical guide", group: "View", run: () => addGuide("x") },
  guideAcross: { label: "Add a horizontal guide", group: "View", run: () => addGuide("y") },
  noGuides: { label: "Remove every guide", group: "View", can: hasGuides, run: removeGuides },
  bare: {
    label: "Show or hide the panels",
    group: "View",
    keys: ["Ctrl+\\", "Ctrl+."],
    run: toggleBare,
  },
  find: {
    label: "Find a command",
    group: "View",
    keys: ["Ctrl+K"],
    run: () => setIsFinding(true),
  },

  layers: opens("layers", "Open Layers"),
  searchLayers: {
    label: "Search Layers",
    group: "Panels",
    keys: ["Ctrl+F"],
    run() {
      opens("layers", "Open Layers").run();
      setIsSearchingLayers(true);
    },
  },
  insert: opens("insert", "Open Insert"),
  tokens: opens("tokens", "Open Tokens"),
  design: {
    label: "Open the design system",
    group: "Panels",
    run: () => setIsDesigning(true),
  },
  notes: opens("notes", "Open Notes"),
  changes: opens("changes", "Open Changes"),
  history: { ...opens("history", "Open History"), can: () => source === "live" },
  side: {
    label: "Fold or unfold the side panel",
    group: "Panels",
    run: () => setIsOpen((open) => !open),
  },
} satisfies Record<string, Action>;

export type ActionId = keyof typeof ACTIONS;

const all: Action[] = Object.values(ACTIONS);

// Actions may share a chord when what is selected says which one it is.
const byChord = Map.groupBy(
  all.flatMap((action) => (action.keys ?? []).map((key) => ({ key, action }))),
  ({ key }) => key,
);

export const isReady = ({ can }: Action) => can?.() ?? true;

export const readyActions = () => all.filter(isReady);

export const actionFor = (chord: string): Action | undefined =>
  byChord.get(chord)?.find(({ action }) => isReady(action))?.action;

// The chords that do something now, which a page leaves to the canvas.
export const chords = createMemo(
  () => [...byChord.keys()].filter((chord) => actionFor(chord) !== undefined),
  { equals: (one, other) => one.join() === other.join() },
);

const SIGNS: Record<string, string> = {
  ArrowLeft: "←",
  ArrowRight: "→",
  ArrowUp: "↑",
  ArrowDown: "↓",
  Escape: "Esc",
  Delete: "Del",
};

// The chord as a person reads it: `Ctrl Shift Z`.
export function written(chord: string): string {
  const [name, ...held] = chord.split(/\+(?!$)/).toReversed() as [string, ...string[]];

  return [...held.toReversed(), SIGNS[name] ?? name].join(" ");
}

export function keysOf(id: ActionId): string | undefined {
  const [first] = (ACTIONS[id] as Action).keys ?? [];

  return first && written(first);
}
