import { createEffect, createRoot, on, untrack } from "solid-js";
import { createStore } from "solid-js/store";
import {
  CHANNEL,
  isNotice,
  isReply,
  type Box,
  type Call,
  type Events,
  type Methods,
  type Notice,
  type Ref,
} from "../../../src/bridge/protocol.ts";
import { documents } from "./frames.ts";
import { hiddenIn } from "./hidden.ts";
import { layerFrame, pageChanged, setLayers } from "./layers.ts";
import { addStep, recording } from "./recorder.ts";
import { hovered, selected, setHovered, setSelected, type Target } from "./selection.ts";
import { pan, zoomByWheel } from "./view.ts";
import { onKeyDown, onKeyUp } from "../canvas/keys.ts";

// The canvas never reads a framed page: the bridge script in the page answers
// what the canvas asks and tells what the person does there. This file is the
// canvas's end of that conversation.

type Waiting = {
  frame: string;
  method: keyof Methods;
  params: unknown;
  resolve: (result: never) => void;
  reject: (error: Error) => void;
};

const waiting = new Map<number, Waiting>();
let counter = 0;

// The boxes the bridge of each frame last reported, in the frame's viewport.
export const [boxes, setBoxes] = createStore<
  Record<string, { hover: Box | null; selected: Box | null } | undefined>
>({});

const originOf = (iframe: HTMLIFrameElement) =>
  iframe.src ? new URL(iframe.src).origin : location.origin;

function post(frame: string, call: Call) {
  const iframe = documents.get(frame);
  if (!iframe?.contentWindow) return;

  iframe.contentWindow.postMessage(call, originOf(iframe));
}

// Asks the bridge of a frame. A page that is still loading has no bridge yet,
// so the call is sent again when the bridge says it is ready.
export function ask<K extends keyof Methods>(
  frame: string,
  method: K,
  params: Methods[K]["params"],
): Promise<Methods[K]["result"]> {
  return new Promise((resolve, reject) => {
    const id = ++counter;

    waiting.set(id, { frame, method, params, resolve, reject });
    post(frame, { channel: CHANNEL, id, method, params });
  });
}

// Drops what a removed frame was asked.
export function forget(frame: string) {
  for (const [id, call] of waiting) {
    if (call.frame !== frame) continue;

    waiting.delete(id);
    call.reject(new Error("the frame is gone"));
  }

  told.delete(frame);
  setBoxes(frame, undefined);
}

const refOf = (target: Target | undefined, frame: string): Ref | null =>
  target?.frame === frame ? { at: target.at, index: target.index } : null;

// What each frame was last told to follow, so a move over one frame does not
// message the others. A page that loads again forgets it.
const told = new Map<string, string>();

// Tells a frame which nodes' boxes to report.
function track(frame: string, again = false) {
  const { hover, selected: chosen } = untrack(() => ({
    hover: refOf(hovered(), frame),
    selected: refOf(selected(), frame),
  }));

  const key = JSON.stringify([hover, chosen]);
  if (!again && told.get(frame) === key) return;
  told.set(frame, key);

  post(frame, {
    channel: CHANNEL,
    id: ++counter,
    method: "track",
    params: { hover, selected: chosen },
  });
}

async function refreshLayers(frame: string) {
  if (frame !== layerFrame()) return;

  try {
    setLayers(frame, await ask(frame, "layers", {}));
  } catch {
    // The frame went away before the page answered.
  }
}

function frameOf(event: MessageEvent): string | undefined {
  for (const [id, iframe] of documents) {
    if (iframe.contentWindow !== event.source) continue;

    return event.origin === originOf(iframe) ? id : undefined;
  }

  return undefined;
}

function heard(frame: string, notice: Notice) {
  const event = notice.event;
  const data = notice.data as Events[typeof event];

  if (event === "ready") {
    for (const [id, call] of waiting) {
      if (call.frame === frame)
        post(frame, { channel: CHANNEL, id, method: call.method, params: call.params });
    }
    track(frame, true);
    for (const at of hiddenIn(frame)) void ask(frame, "hide", { at, hidden: true });
  }

  // A page that loads again forgets it is recording.
  if (event === "ready" && recording() === frame) void ask(frame, "record", { on: true });

  if (event === "step") addStep(data as Events["step"]);

  if (event === "ready" || event === "changed") {
    pageChanged();
    void refreshLayers(frame);
  }

  if (event === "hover") {
    const ref = data as Events["hover"];
    setHovered(ref ? { frame, ...ref } : undefined);
  }

  if (event === "select") {
    const ref = data as Events["select"];
    setSelected(ref ? { frame, ...ref } : undefined);
  }

  if (event === "boxes") setBoxes(frame, data as Events["boxes"]);

  if (event === "key") {
    const key = data as Events["key"];
    if (key.type === "keydown") onKeyDown(key);
    else onKeyUp(key);
  }

  if (event === "pan") {
    const { dx, dy } = data as Events["pan"];
    pan(dx, dy);
  }

  if (event === "wheel") {
    const { x, y, deltaY } = data as Events["wheel"];
    const iframe = documents.get(frame)!;
    const box = iframe.getBoundingClientRect();
    const scale = box.width / iframe.offsetWidth;

    zoomByWheel(box.x + x * scale, box.y + y * scale, deltaY);
  }
}

function hear(event: MessageEvent) {
  const frame = frameOf(event);
  if (!frame) return;

  if (isReply(event.data)) {
    const call = waiting.get(event.data.id);
    if (!call) return;

    waiting.delete(event.data.id);
    if (event.data.error !== undefined) call.reject(new Error(event.data.error));
    else call.resolve(event.data.result as never);
  } else if (isNotice(event.data)) {
    heard(frame, event.data);
  }
}

// Starts hearing the frames. The bridges are told which nodes to follow
// whenever the hovered or the selected node changes.
export function connect() {
  window.addEventListener("message", hear);

  createRoot(() => {
    // A new selection drops the old box at once: the bridge reports the new
    // one on its next measure, and the old one would outline the wrong node.
    createEffect(
      on(
        selected,
        () => {
          for (const frame of Object.keys(boxes)) setBoxes(frame, "selected", null);
        },
        { defer: true },
      ),
    );

    createEffect(() => {
      hovered();
      selected();

      for (const frame of documents.keys()) track(frame);
    });

    createEffect(() => {
      const frame = layerFrame();
      if (frame) void refreshLayers(frame);
    });
  });
}
