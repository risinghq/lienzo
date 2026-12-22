import { cssOf, STEP, variantAt } from "./classes.ts";
import type { Item, Node } from "./doc.ts";
import type { Store } from "./store.ts";

export type Selection = { id: string; frame: Frame; instance: number };

export type Spot = "pt" | "pr" | "pb" | "pl" | "gap-x" | "gap-y";

export type Grab = { value: number; to(value: number): void; release(): void; cancel(): void };

export type Point = { x: number; y: number };

export type Frame = {
  root: HTMLElement;
  width: number;
  resize(width: number, scale: number): void;
  setHeight(height: number): void;
  select(selection: Selection | undefined): void;
  element(id: string, instance?: number): HTMLElement;
  handleAt(spot: Spot): Point | undefined;
  grab(spot: Spot): Grab;
};

type Box = { x: number; y: number; width: number; height: number };
type Band = Box & { spot: Spot; value: number; held: boolean };

const MOST = 96;
const ROOM_FOR_HANDLES = 36;

const PROPERTIES = {
  pt: "paddingTop",
  pr: "paddingRight",
  pb: "paddingBottom",
  pl: "paddingLeft",
  "gap-x": "columnGap",
  "gap-y": "rowGap",
} as const;

const NAMES: Record<Spot, string> = {
  pt: "padding-top",
  pr: "padding-right",
  pb: "padding-bottom",
  pl: "padding-left",
  "gap-x": "column-gap",
  "gap-y": "row-gap",
};

const isAcross = (spot: Spot) => spot === "pl" || spot === "pr" || spot === "gap-x";

const isGap = (spot: Spot) => spot === "gap-x" || spot === "gap-y";

function draw(node: Node, item?: Item): HTMLElement[] {
  const items = node.each ? node.each.items : [item];

  return items.map((own) => {
    // A demo link goes nowhere, so it is drawn as text.
    const element = document.createElement(node.tag === "a" ? "span" : node.tag);
    element.dataset.node = node.id;
    if (element instanceof HTMLImageElement) {
      element.src = node.src ?? own!.src!;
      element.alt = "";
      element.draggable = false;
      element.decoding = "async";
    } else {
      const text = node.field ? own![node.field] : node.text;
      if (text) element.textContent = text;
    }
    element.append(...(node.children ?? []).flatMap((child) => draw(child, own)));

    return element;
  });
}

function make(className: string, parent?: HTMLElement): HTMLElement {
  const element = document.createElement("div");
  element.className = className;
  parent?.append(element);

  return element;
}

function place(element: HTMLElement, { x, y, width, height }: Box): void {
  element.style.cssText = `left:${x}px;top:${y}px;width:${width}px;height:${height}px`;
}

function paddingBands(box: Box, sizes: Record<Spot, number>, scale: number): Band[] {
  const [top, right, bottom, left] = (["pt", "pr", "pb", "pl"] as const).map(
    (side) => sizes[side] * scale,
  ) as [number, number, number, number];
  const { x, y, width, height } = box;
  const middle = Math.max(0, height - top - bottom);

  return (
    [
      ["pt", { x, y, width, height: top }],
      ["pr", { x: x + width - right, y: y + top, width: right, height: middle }],
      ["pb", { x, y: y + height - bottom, width, height: bottom }],
      ["pl", { x, y: y + top, width: left, height: middle }],
    ] as [Spot, Box][]
  ).map(([spot, band]) => ({ ...band, spot, value: sizes[spot], held: true }));
}

function gapBands(children: Box[], sizes: Record<Spot, number>): Band[] {
  const seen = new Set<Spot>();

  return children.slice(1).flatMap((after, index) => {
    const before = children[index]!;
    const inRow = after.x >= before.x + before.width - 1;
    const spot: Spot = inRow ? "gap-x" : "gap-y";
    if (sizes[spot] === 0) return [];

    const held = !seen.has(spot);
    seen.add(spot);
    const right = Math.max(...children.map((child) => child.x + child.width));
    const left = Math.min(...children.map((child) => child.x));
    const band = inRow
      ? {
          x: before.x + before.width,
          y: before.y,
          width: after.x - before.x - before.width,
          height: Math.max(before.height, after.height),
        }
      : {
          x: left,
          y: before.y + before.height,
          width: right - left,
          height: after.y - before.y - before.height,
        };

    return [{ ...band, spot, value: sizes[spot], held }];
  });
}

export function createFrame(store: Store, onSelect: (selection: Selection) => void): Frame {
  const root = make("frame");
  const label = make("frame-label", root);
  const view = make("frame-view", root);
  const page = make("frame-page", view);
  const overlay = make("frame-overlay", root);
  page.append(...draw(store.doc.root));

  const elements = [...page.querySelectorAll<HTMLElement>("[data-node]")];
  let scale = 1;
  let height = 844;
  let selection: Selection | undefined;
  let holding: Spot | undefined;

  const instances = (id: string) => elements.filter((element) => element.dataset.node === id);

  const boxOf = (element: Element): Box => {
    const origin = view.getBoundingClientRect();
    const { left, top, width: across, height: down } = element.getBoundingClientRect();
    return { x: left - origin.left, y: top - origin.top, width: across, height: down };
  };

  const sizesOf = (element: HTMLElement): Record<Spot, number> => {
    const style = getComputedStyle(element);
    return Object.fromEntries(
      Object.entries(PROPERTIES).map(([spot, property]) => [
        spot,
        Number.parseFloat(style[property]) || 0,
      ]),
    ) as Record<Spot, number>;
  };

  const bandsOf = (element: HTMLElement): Band[] => {
    const box = boxOf(element);
    const sizes = sizesOf(element);
    const children = [...element.children]
      .map((child) => ({ child, order: Number(getComputedStyle(child).order) }))
      .sort((a, b) => a.order - b.order)
      .map(({ child }) => boxOf(child));

    return [
      ...paddingBands(box, sizes, scale).filter(({ value }) => value > 0),
      ...gapBands(children, sizes),
    ];
  };

  const drawHandle = (band: Band) => {
    const handle = make("handle", overlay);
    handle.classList.toggle("is-down", !isAcross(band.spot));
    handle.classList.toggle("is-gap", isGap(band.spot));
    handle.dataset.spot = band.spot;
    // The frame clips a tall band, so its handle stays in the part that shows.
    const bottom = Math.min(band.y + band.height, height * scale);
    handle.style.left = `${band.x + band.width / 2}px`;
    handle.style.top = `${(band.y + bottom) / 2}px`;
    if (holding === band.spot) {
      handle.classList.add("is-held");
      const value = make("handle-value", handle);
      value.textContent = `${NAMES[band.spot]} ${band.value}`;
    }
  };

  const drawOverlay = () => {
    overlay.replaceChildren();
    if (!selection) return;
    const { id, instance } = selection;
    const owners = instances(id);
    if (selection.frame !== frame) {
      for (const owner of owners) place(make("echo", overlay), boxOf(owner));
      return;
    }

    owners.forEach((owner, index) => {
      if (index !== instance) place(make("echo", overlay), boxOf(owner));
    });
    const owner = owners[instance]!;
    const box = boxOf(owner);
    const shown = bandsOf(owner).filter(({ y }) => y < height * scale);
    const clip = make("frame-clip", overlay);
    for (const band of shown) {
      const shade = make("band", clip);
      shade.classList.toggle("is-gap", isGap(band.spot));
      place(shade, band);
    }
    const outline = make("outline", clip);
    place(outline, box);
    const tag = make("tag", outline);
    tag.textContent = `${owner.tagName === "SPAN" ? "a" : owner.tagName.toLowerCase()} ${Math.round(box.width / scale)} × ${Math.round(box.height / scale)}`;
    tag.classList.toggle("is-inside", box.y < 18);

    if (Math.min(box.width, box.height) < ROOM_FOR_HANDLES) return;
    for (const band of shown) if (band.held) drawHandle(band);
  };

  const render = () => {
    for (const element of elements) {
      element.style.cssText = cssOf(store.state.classes[element.dataset.node!]!, frame.width);
    }
    for (const [name, value] of Object.entries(store.state.tokens)) {
      page.style.setProperty(name, value);
    }
    label.textContent = `/ ${Math.round(frame.width)} × ${height}`;
    drawOverlay();
  };

  const drag = (event: PointerEvent, spot: Spot) => {
    event.preventDefault();
    const start = isAcross(spot) ? event.clientX : event.clientY;
    const held = frame.grab(spot);
    // A padding handle on the far side grows its value towards the content.
    const direction = spot === "pr" || spot === "pb" ? -1 : 1;
    // The overlay outlives each redraw, a handle does not.
    overlay.setPointerCapture(event.pointerId);
    const move = (moved: PointerEvent) => {
      const now = isAcross(spot) ? moved.clientX : moved.clientY;
      held.to(held.value + ((now - start) * direction) / scale);
    };
    const end = (ended: Event) => {
      overlay.removeEventListener("pointermove", move);
      overlay.removeEventListener("pointerup", end);
      overlay.removeEventListener("pointercancel", end);
      if (ended.type === "pointerup") held.release();
      else held.cancel();
    };
    overlay.addEventListener("pointermove", move);
    overlay.addEventListener("pointerup", end);
    overlay.addEventListener("pointercancel", end);
  };

  overlay.addEventListener("pointerdown", (event) => {
    const handle = (event.target as Element).closest<HTMLElement>(".handle");
    if (handle && event.button === 0) drag(event, handle.dataset.spot as Spot);
  });

  view.addEventListener("click", (event) => {
    const element = (event.target as Element).closest<HTMLElement>("[data-node]");
    if (!element) return;
    const id = element.dataset.node!;
    onSelect({ id, frame, instance: instances(id).indexOf(element) });
  });

  const frame: Frame = {
    root,
    width: 390,
    resize(width, nextScale) {
      frame.width = width;
      scale = nextScale;
      page.style.width = `${width}px`;
      page.style.transform = `scale(${scale})`;
      frame.setHeight(height);
    },
    setHeight(next) {
      height = next;
      view.style.width = `${frame.width * scale}px`;
      view.style.height = `${height * scale}px`;
      page.style.minHeight = `${height}px`;
      render();
    },
    select(next) {
      selection = next;
      drawOverlay();
    },
    element: (id, instance = 0) => instances(id)[instance]!,
    handleAt(spot) {
      const handle = overlay.querySelector(`[data-spot="${spot}"]`)?.getBoundingClientRect();
      return handle && { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 };
    },
    grab(spot) {
      const { id, instance } = selection!;
      const value = sizesOf(instances(id)[instance]!)[spot];
      const variant = variantAt(frame.width);
      let shown = value;
      const classAt = (px: number) => `${variant}${spot}-${px / STEP}`;
      holding = spot;
      drawOverlay();
      const drop = () => {
        holding = undefined;
        drawOverlay();
      };

      return {
        value,
        to(next) {
          const snapped = Math.min(MOST, Math.max(STEP, Math.round(next / STEP) * STEP));
          if (snapped === shown) return;
          shown = snapped;
          store.preview(id, classAt(shown));
        },
        release() {
          if (shown === value) store.cancel();
          else store.setClass(id, classAt(shown), "canvas");
          drop();
        },
        cancel() {
          store.cancel();
          drop();
        },
      };
    },
  };

  for (const image of page.querySelectorAll("img")) image.addEventListener("load", drawOverlay);
  store.subscribe(render);

  return frame;
}
