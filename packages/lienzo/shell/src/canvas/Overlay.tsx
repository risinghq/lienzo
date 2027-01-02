import { createSignal, For, onCleanup, Show } from "solid-js";
import type { Box as Measured, Insets } from "../../../src/bridge/protocol.ts";
import { fileOf } from "../../../src/source/location.ts";
import { agentOn } from "../state/features/agents.ts";
import { drawn } from "../state/gestures/area.ts";
import { boxesOf } from "../state/frames/boxes.ts";
import { openInPage, openOnLabel } from "../state/frames/contextMenu.ts";
import { drag, isDragging } from "../state/gestures/drag.ts";
import { surfaces } from "../state/frames/frames.ts";
import { holding, measuring } from "../state/keys.ts";
import { moving } from "../state/gestures/moving.ts";
import { notesOn } from "../state/features/notes.ts";
import { frameBeneath } from "../state/frames/point.ts";
import { recording } from "../state/frames/recorder.ts";
import {
  area,
  hovered,
  isSame,
  selected,
  selection,
  type Target,
} from "../state/frames/selection.ts";
import { spacing } from "../state/source/spacing.ts";
import { sweep } from "../state/gestures/sweep.ts";
import { isWriting } from "../state/source/typing.ts";
import { writable } from "../state/source/writing.ts";
import { AgentBox } from "./AgentBox.tsx";
import { distancesBetween, type Distances } from "./distances.ts";
import { Grip, Handles } from "./Handles.tsx";
import { MoveGrip } from "./MoveGrip.tsx";
import { Pins, type Pin } from "./Pins.tsx";
import { Ruler } from "./Ruler.tsx";
import {
  gapBands,
  gapHandles,
  HANDLES,
  isVertical,
  place,
  propertyOf,
  scaled,
  sizeHandles,
  spacingBands,
  spacingHandles,
  type Band,
  type Handle,
  type Rect,
  type Sizes,
  type Spot,
} from "../lib/spacing.ts";

type Box = { x: number; y: number; width: number; height: number; label: string };

function boxOf(target: Target | undefined, kind: "hover" | "selected"): Box | undefined {
  return target && clipped(target.frame, boxesOf(target.frame)?.[kind]);
}

// Beside the selected one, in its frame.
function boxesBeside(kind: "others" | "alike"): Box[] {
  const frame = selected()?.frame;
  if (frame === undefined) return [];

  return (boxesOf(frame)?.[kind] ?? []).flatMap((inner) => clipped(frame, inner) ?? []);
}

function clipped(
  frame: string,
  inner: (Rect & Partial<Pick<Measured, "tag">>) | null | undefined,
): Box | undefined {
  const surface = surfaces.get(frame);
  if (!surface || !inner) return undefined;

  const outer = surface.getBoundingClientRect();
  const scale = outer.width / surface.offsetWidth;

  const left = Math.max(outer.left, outer.left + inner.x * scale);
  const top = Math.max(outer.top, outer.top + inner.y * scale);
  const right = Math.min(outer.right, outer.left + (inner.x + inner.width) * scale);
  const bottom = Math.min(outer.bottom, outer.top + (inner.y + inner.height) * scale);
  if (right <= left || bottom <= top) return undefined;

  const size = `${Math.round(inner.width)} × ${Math.round(inner.height)}`;
  const label = inner.tag ? `${inner.tag} ${size}` : size;

  return { x: left, y: top, width: right - left, height: bottom - top, label };
}

// A frame that records takes every click.
function pinsShown(): Pin[] {
  return [...surfaces.keys()].flatMap((frame) => {
    if (recording() === frame) return [];

    return (boxesOf(frame)?.marks ?? []).flatMap(({ ref, box }) => {
      const notes = notesOn(ref);
      const pinAt = (inner: Rect, ids: number[]): Pin[] => {
        const shown = ids.length > 0 && clipped(frame, inner);
        return shown ? [{ ids, x: shown.x, y: shown.y }] : [];
      };

      return [
        ...pinAt(
          box,
          notes.flatMap(({ id, area }) => (area ? [] : [id])),
        ),
        ...notes.flatMap(({ id, area }) => (area ? pinAt(areaIn(box, area), [id]) : [])),
      ];
    });
  });
}

const areaIn = (holder: Rect, area: Rect): Rect => ({
  ...area,
  x: holder.x + area.x,
  y: holder.y + area.y,
});

// The area being drawn, or the one that a note is or will be about.
function areaBox(): Box | undefined {
  const now = drawn();
  if (now) return clipped(now.frame, now.area);

  const chosen = area();
  const holder = chosen && boxesOf(chosen.target.frame)?.selected;
  return holder ? clipped(chosen.target.frame, areaIn(holder, chosen.box)) : undefined;
}

function sweepBox(): Box | undefined {
  const now = sweep();

  return now && clipped(now.frame, now.area);
}

function touchedBoxes(): Box[] {
  const now = sweep();

  return (now?.touched ?? []).flatMap(({ box }) => clipped(now!.frame, box) ?? []);
}

type AtWork = { agent: string; doing?: string; box: Box };

function agentsShown(): AtWork[] {
  return [...surfaces.keys()].flatMap((frame) =>
    (boxesOf(frame)?.marks ?? []).flatMap(({ ref, box }) => {
      const work = agentOn(ref);
      if (!work) return [];

      const { agent, doing, area } = work;
      const shown = clipped(frame, area ? areaIn(box, area) : box);
      return shown ? { agent, doing, box: shown } : [];
    }),
  );
}

type Bands = {
  frame: Box;
  bands: Band[];
  handles: Handle[];
  insets: Insets;
  guides: Rect[];
  scale: number;
};

// None while the element itself is moved.
function draggedSpot(): Spot | undefined {
  const values = drag()?.values;

  return values && HANDLES.find((spot) => propertyOf(spot) in values);
}

function shownSizes(target: Target): Sizes | undefined {
  const sizes = spacing();
  const dragged = drag();
  if (!sizes || !dragged || !isSame(dragged.target, target)) return sizes;

  const spots = HANDLES.filter((spot) => propertyOf(spot) in dragged.values);
  if (spots.length === 0) return { ...sizes, insets: dragged.values };

  return spots.reduce<Sizes>(
    (shown, spot) => ({
      ...shown,
      [spot.kind]: { ...shown[spot.kind], [spot.side]: dragged.values[propertyOf(spot)] },
    }),
    sizes,
  );
}

function bandsOf(target: Target | undefined): Bands | undefined {
  const sizes = target && shownSizes(target);
  if (!target || !sizes) return undefined;

  const surface = surfaces.get(target.frame);
  const { selected: inner, gaps = [], guides = [] } = boxesOf(target.frame) ?? {};
  if (!surface || !inner) return undefined;

  const outer = surface.getBoundingClientRect();
  const scale = outer.width / surface.offsetWidth;
  const bands = [
    ...spacingBands(inner, sizes.margin, sizes.border, sizes.padding),
    ...gapBands(gaps, sizes.gap),
  ].map((band) => ({ ...band, ...scaled(band, scale) }));
  const handled = writable() && !holding() && recording() !== target.frame;

  return {
    frame: { x: outer.left, y: outer.top, width: outer.width, height: outer.height, label: "" },
    bands,
    handles: handled
      ? [
          ...spacingHandles(inner, sizes, scale),
          ...gapHandles(bands),
          ...sizeHandles(inner, sizes.size, scale),
        ]
      : [],
    // Several elements would all go to one place.
    insets: handled && selection().length === 1 ? sizes.insets : {},
    guides: isDragging() ? guides.map((one) => scaled(one, scale)) : [],
    scale,
  };
}

// The line or the box where a dragged element would go.
function landingShown(): (Rect & { inside: boolean; file?: string }) | undefined {
  const { cargo, frame, landing } = moving() ?? {};
  const surface = frame === undefined ? undefined : surfaces.get(frame);
  if (!cargo || !surface || !landing) return undefined;

  const outer = surface.getBoundingClientRect();
  const mark = scaled(landing.mark, outer.width / surface.offsetWidth);

  return {
    ...mark,
    x: outer.x + mark.x,
    y: outer.y + mark.y,
    inside: landing.place === "inside",
    // An element that moves stays in its file.
    file: "targets" in cargo ? undefined : fileOf(landing.to),
  };
}

type Measurement = { frame: Rect; scale: number; found: Distances };

// From the selection to the element under the pointer, in the page's own px.
function measurement(): Measurement | undefined {
  const target = selected();
  const pointed = hovered();
  if (!measuring() || isDragging() || !target || !pointed) return undefined;
  if (target.frame !== pointed.frame || isSame(target, pointed)) return undefined;

  const surface = surfaces.get(target.frame);
  const { selected: from, hover: to } = boxesOf(target.frame) ?? {};
  if (!surface || !from || !to) return undefined;

  const { x, y, width, height } = surface.getBoundingClientRect();
  return {
    frame: { x, y, width, height },
    scale: width / surface.offsetWidth,
    found: distancesBetween(from, to),
  };
}

const BESIDE = 18;

function hasRoom(band: Band, handled: boolean): boolean {
  if (band.height < 12 || band.width < 14) return false;

  const along = isVertical(band.side) ? band.width : band.height;
  return !handled || along >= BESIDE * 3;
}

function besideHandle(band: Band) {
  const [x, y] = isVertical(band.side) ? [BESIDE, 0] : [0, BESIDE];
  return { transform: `translate(${x}px, ${y}px)` };
}

function sameValue<Value extends Bands | Measurement | AtWork[] | Pin[] | undefined>(
  a: Value,
  b: Value,
): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function same(a: Box | undefined, b: Box | undefined): boolean {
  return a?.x === b?.x && a?.y === b?.y && a?.width === b?.width && a?.height === b?.height;
}

function sameAll(a: Box[], b: Box[]): boolean {
  return a.length === b.length && a.every((box, at) => same(box, b[at]));
}

function placed(insets: Insets): string {
  return Object.entries(insets)
    .map(([side, value]) => `${side} ${Math.round(value)}`)
    .join(" ");
}

export function Overlay() {
  const [hoverBox, setHoverBox] = createSignal<Box | undefined>(undefined, { equals: same });
  const [selectBox, setSelectBox] = createSignal<Box | undefined>(undefined, { equals: same });
  const [others, setOthers] = createSignal<Box[]>([], { equals: sameAll });
  const [likes, setLikes] = createSignal<Box[]>([], { equals: sameAll });

  const [bands, setBands] = createSignal<Bands | undefined>(undefined, { equals: sameValue });
  const [measured, setMeasured] = createSignal<Measurement | undefined>(undefined, {
    equals: sameValue,
  });
  const [areaShown, setAreaShown] = createSignal<Box | undefined>(undefined, { equals: same });
  const [sweepShown, setSweepShown] = createSignal<Box | undefined>(undefined, { equals: same });
  const [agents, setAgents] = createSignal<AtWork[]>([], { equals: sameValue });
  const [pins, setPins] = createSignal<Pin[]>([], { equals: sameValue });

  let root!: HTMLDivElement;
  let handle = requestAnimationFrame(function measure() {
    // What a sweep would leave out of the selection is not shown as selected.
    const isLeft = sweep()?.adds === false;
    setHoverBox(isWriting() ? undefined : boxOf(hovered(), "hover"));
    setSelectBox(isLeft ? undefined : boxOf(selected(), "selected"));
    setOthers([...(isLeft ? [] : boxesBeside("others")), ...touchedBoxes()]);
    setLikes(sweep() || isWriting() || drag()?.alone ? [] : boxesBeside("alike"));
    setSweepShown(sweepBox());
    const distances = measurement();
    setMeasured(distances);
    const areaNow = areaBox();
    setAreaShown(areaNow);
    // The bands and their numbers would lie under the distances or the area, and
    // over the words being typed.
    setBands(distances || areaNow || sweep() || isWriting() ? undefined : bandsOf(selected()));
    setAgents(agentsShown());
    setPins(pinsShown());

    handle = requestAnimationFrame(measure);
  });

  onCleanup(() => cancelAnimationFrame(handle));

  // A handle covers a part of a page, and the menu is about the page.
  function openMenu(event: MouseEvent) {
    const frame = frameBeneath(event);
    if (frame === undefined) return;

    event.preventDefault();
    void openInPage(frame, event);
  }

  function openLabelMenu(event: MouseEvent) {
    const target = selected();
    if (!target) return;

    event.preventDefault();
    event.stopPropagation();
    void openOnLabel(target, event);
  }

  const cursor = () => {
    const now = moving();
    if (now) return now.landing ? (now.copies ? "copy" : "grabbing") : "no-drop";
    if (!drag()) return undefined;

    const spot = draggedSpot();
    if (!spot) return measuring() ? "copy" : "move";
    return isVertical(spot.side) ? "ns-resize" : "ew-resize";
  };

  const movable = () => {
    const target = selected();
    if (!target || target.at === "") return false;

    return !holding() && !isWriting() && recording() !== target.frame;
  };

  const grip = () => {
    const now = bands();
    return now && Object.keys(now.insets).length > 0 ? now : undefined;
  };

  return (
    <div
      ref={root}
      class="pointer-events-none fixed inset-0 z-10 select-none"
      style={{ cursor: cursor() }}
      data-overlay
      onContextMenu={openMenu}
    >
      <Show when={hoverBox()}>
        {(box) => <div class="absolute outline outline-1 outline-accent/60" style={place(box())} />}
      </Show>

      <For each={others()}>
        {(box) => (
          <div
            class="absolute outline outline-2 outline-accent"
            data-also-selected
            style={place(box)}
          />
        )}
      </For>

      <For each={likes()}>
        {(box) => (
          <div
            class="absolute outline outline-1 outline-accent outline-dashed"
            data-alike
            style={place(box)}
          />
        )}
      </For>

      <Show when={selectBox()}>
        {(box) => (
          <div
            class="absolute outline outline-2 outline-accent"
            data-selection
            style={place(box())}
          >
            <span
              class="absolute bottom-[calc(100%+4px)] -left-0.5 rounded bg-accent px-1.5 py-px font-mono text-tag whitespace-nowrap text-on-accent"
              onContextMenu={openLabelMenu}
            >
              <Show
                when={grip()}
                fallback={
                  <Show when={movable()} fallback={box().label}>
                    <MoveGrip surface={root}>{box().label}</MoveGrip>
                  </Show>
                }
              >
                {(shown) => (
                  <Grip insets={shown().insets} scale={shown().scale} surface={root}>
                    {isDragging() && !draggedSpot() ? placed(shown().insets) : box().label}
                  </Grip>
                )}
              </Show>
            </span>
          </div>
        )}
      </Show>

      <Show when={bands()}>
        {(shown) => (
          <div class="absolute overflow-hidden" style={place(shown().frame)} data-spacing>
            <For each={shown().bands}>
              {(band) => (
                <div
                  class={[
                    "absolute flex items-center justify-center overflow-hidden font-mono text-tag text-black",
                    {
                      "bg-orange-400/25": band.kind === "margin",
                      "bg-green-400/25": band.kind === "padding",
                      "bg-fuchsia-400/25": band.kind === "gap",
                    },
                  ]}
                  data-band={propertyOf(band)}
                  style={{
                    left: `${band.x}px`,
                    top: `${band.y}px`,
                    width: `${band.width}px`,
                    height: `${band.height}px`,
                  }}
                >
                  <Show when={hasRoom(band, shown().handles.length > 0)}>
                    <span style={shown().handles.length > 0 ? besideHandle(band) : {}}>
                      {band.value}
                    </span>
                  </Show>
                </div>
              )}
            </For>

            <For each={shown().guides}>
              {(guide) => (
                <div
                  class="absolute min-h-px min-w-px bg-red-500"
                  data-guide
                  style={place(guide)}
                />
              )}
            </For>

            <Handles handles={shown().handles} scale={shown().scale} surface={root} />
          </div>
        )}
      </Show>

      <Show when={measured()}>
        {(shown) => <Ruler frame={shown().frame} scale={shown().scale} found={shown().found} />}
      </Show>

      <Show when={landingShown()}>
        {(mark) => (
          <div
            class={[
              "absolute min-h-0.5 min-w-0.5",
              {
                "bg-red-500": !mark().inside,
                "bg-red-500/15 outline outline-2 outline-red-500": mark().inside,
              },
            ]}
            data-landing
            style={place(mark())}
          >
            <Show when={mark().file}>
              {(file) => (
                <span class="absolute bottom-[calc(100%+2px)] left-0 rounded bg-red-600 px-1.5 py-px font-mono text-tag whitespace-nowrap text-on-accent">
                  {file()}
                </span>
              )}
            </Show>
          </div>
        )}
      </Show>

      <Show when={areaShown()}>
        {(box) => (
          <div
            class="absolute bg-accent/15 outline outline-2 outline-dashed outline-accent"
            data-area
            style={place(box())}
          />
        )}
      </Show>

      <Show when={sweepShown()}>
        {(box) => (
          <div
            class="absolute bg-accent/10 outline outline-1 outline-accent"
            data-sweep
            style={place(box())}
          />
        )}
      </Show>

      <For each={agents()}>{(work) => <AgentBox {...work} />}</For>

      <Pins pins={pins()} />
    </div>
  );
}
