import { createMemo } from "solid-js";
import { isDrawing, setIsDrawing, stopDrawing } from "./area.ts";
import { copySelected, cutSelected, hasCopy, paste } from "./clipboard.ts";
import { cancelDrag, isDragging } from "./drag.ts";
import { apply, duplicateSelected, removeSelected, stepBack, stepForward } from "./edits.ts";
import { enter, toParent, toSibling } from "./family.ts";
import { setIsSearchingLayers } from "./layers.ts";
import { copyStyle, hasStyle, pasteStyle } from "./look.ts";
import { cancelMoving, moving } from "./moving.ts";
import { setNotice } from "./notice.ts";
import { setIsFinding } from "./palette.ts";
import { setIsBare, setIsOpen, setPanel, type PanelId } from "./panel.ts";
import { recording } from "./recorder.ts";
import { isGone, selected, selection, setSelected } from "./selection.ts";
import { cancelSweep, sweep } from "./sweep.ts";
import { fit, fitSelection, zoomBy, zoomTo } from "./view.ts";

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

// In a page that records, its keys are a visitor's.
const canDraw = () => recording() === undefined;

function leave() {
  if (sweep()) cancelSweep();
  else if (isDrawing()) stopDrawing();
  else if (moving()) cancelMoving();
  else if (isDragging()) void cancelDrag();
  else setSelected(undefined);
}

function move(place: "earlier" | "later") {
  if (selection().length > 1) setNotice("Select one element to move it.");
  else void apply("element.move", { at: selected()!.at, place });
}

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
      sweep() !== undefined ||
      isDrawing() ||
      moving() !== undefined ||
      isDragging() ||
      selected() !== undefined ||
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
    can: hasElement,
    run: duplicateSelected,
  },
  remove: {
    label: "Delete",
    group: "Edit",
    keys: ["Delete", "Backspace"],
    can: hasElement,
    run: () => removeSelected(),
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
  draw: {
    label: "Ask for a change in an area",
    group: "Edit",
    keys: ["A"],
    can: canDraw,
    run: () => setIsDrawing(true),
  },

  fit: { label: "Zoom to fit every frame", group: "View", keys: ["Shift+1"], run: fit },
  fitSelection: {
    label: "Zoom to the selection",
    group: "View",
    keys: ["Shift+2"],
    can: () => selected() !== undefined,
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
  notes: opens("notes", "Open Notes"),
  changes: opens("changes", "Open Changes"),
  side: {
    label: "Fold or unfold the side panel",
    group: "Panels",
    run: () => setIsOpen((open) => !open),
  },
} satisfies Record<string, Action>;

export type ActionId = keyof typeof ACTIONS;

const all: Action[] = Object.values(ACTIONS);
const byChord = new Map(all.flatMap((action) => (action.keys ?? []).map((key) => [key, action])));

export const isReady = ({ can }: Action) => can?.() ?? true;

export const readyActions = () => all.filter(isReady);

export function actionFor(chord: string): Action | undefined {
  const action = byChord.get(chord);

  return action && isReady(action) ? action : undefined;
}

// The chords that do something now, which a page leaves to the canvas.
export const chords = createMemo(
  () => [...byChord].flatMap(([chord, action]) => (isReady(action) ? chord : [])),
  [],
  { equals: (one, other) => one.join() === other.join() },
);

const SIGNS: Record<string, string> = {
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
