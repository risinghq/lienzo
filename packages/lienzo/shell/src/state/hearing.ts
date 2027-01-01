import { createEffect, createRoot } from "solid-js";
import { isNotice, isReply, type Events, type Notice } from "../../../src/bridge/protocol.ts";
import { chords } from "./actions.ts";
import { awoke } from "./awaited.ts";
import { abandon, answer, ask, askAgain, originOf, tell } from "./bridge.ts";
import { setBoxes } from "./boxes.ts";
import { openInPage } from "./contextMenu.ts";
import { filesCame } from "./file-drag.ts";
import { documents, frames } from "./frames.ts";
import { hiddenIn } from "./hidden.ts";
import { onKeyDown, onKeyUp } from "./keys.ts";
import { forgetLayers, layerFrame, pageChanged, setLayers } from "./layers.ts";
import { forgetCarried } from "./moving.ts";
import { setNotice } from "./notice.ts";
import { dragged, leaveDrag } from "./pageDrag.ts";
import { askPointer, followPeople, pointedIn } from "./people.ts";
import { pointerAt } from "./point.ts";
import { saw } from "./problems.ts";
import { addStep, recording } from "./recorder.ts";
import { isReady, setReady } from "./ready.ts";
import { setScroll } from "./scrolls.ts";
import { select, setHovered } from "./selection.ts";
import { followSelection, track, untrackFrame } from "./tracking.ts";
import { isStill } from "./tier.ts";
import { themeOf } from "./tokens.ts";
import { began, ended, forgetWriting } from "./typing.ts";
import { setDrawn } from "./variations.ts";
import { pan, zoomByWheel } from "./view.ts";

// The page of a frame stopped. What it told of its versions and its layers
// still holds, for the page that starts in its place.
export function sleep(frame: string) {
  leaveDrag(frame);
  forgetCarried(frame);
  abandon(frame);
  untrackFrame(frame);
  forgetWriting(frame);
  setReady(frame, false);
}

export function forget(frame: string) {
  sleep(frame);
  setBoxes(frame, undefined);
  setScroll(frame, undefined);
  setDrawn(frame, undefined);
  forgetLayers(frame);
}

const hasTree = (frame: string) => frame === layerFrame() && isReady(frame);

async function refreshLayers(frame: string) {
  try {
    setLayers(frame, await ask(frame, "layers", {}));
  } catch {
    return;
  }
}

function frameOf(event: MessageEvent): string | undefined {
  for (const [id, iframe] of documents) {
    if (iframe.contentWindow !== event.source) continue;

    return event.origin === originOf(iframe) ? id : undefined;
  }

  return undefined;
}

// The page cancels the press of a click, so the browser leaves the focus on the
// control used last, and that control would take the next key. The focus does
// not go to the page: what is typed after Ctrl+K has to reach the list it opens.
// Nor does the browser close an open menu, as it does for a press outside a page.
function leaveControl() {
  for (const open of document.querySelectorAll<HTMLElement>("[popover=auto]:popover-open")) {
    open.hidePopover();
  }

  const focused = document.activeElement;
  if (focused instanceof HTMLElement && focused.localName !== "iframe") focused.blur();
}

function heard(frame: string, notice: Notice) {
  const event = notice.event;
  const data = notice.data as Events[typeof event];

  if (event === "ready") {
    saw({ fresh: frame });
    setReady(frame, false);
    leaveDrag(frame);
    forgetCarried(frame);
    forgetWriting(frame);
    track(frame, true);
    tell(frame, "keys", { chords: chords() });
    for (const at of hiddenIn(frame)) tell(frame, "hide", { at, hidden: true });
    if (isStill()) tell(frame, "still", { on: true });
    askPointer(frame);
    if (recording() === frame) tell(frame, "record", { on: true });

    const { shows, theme } = frames.find(({ id }) => id === frame) ?? {};
    if (theme) tell(frame, "theme", { theme: themeOf({ theme })! });
    if (shows) tell(frame, "show", { version: { ...shows }, reveal: true });
  }

  if (event === "drawn") {
    setReady(frame, true);
    awoke(frame);
    askAgain(frame);
  }

  if (event === "problem") {
    const { text, path } = data as Events["problem"];
    saw({ problem: { from: "page", text, where: path, frame } });
  }

  if (event === "variations") setDrawn(frame, data as Events["variations"]);

  if (event === "step") addStep(data as Events["step"]);

  if (event === "stopped") {
    const { step } = data as Events["stopped"];
    const flow = frames.find(({ id }) => id === frame)?.flow;
    if (flow) setNotice(`“${flow.id}” stopped at step ${step}: its element is not on the page.`);
  }

  if (event === "writing") began(frame, data as Events["writing"]);

  if (event === "wrote") void ended(frame, data as Events["wrote"]);

  if (event === "drawn" || event === "changed") {
    pageChanged();
  }

  if (event === "changed" && hasTree(frame)) void refreshLayers(frame);

  if (event === "hover") {
    const ref = data as Events["hover"];
    setHovered(ref ? { frame, ...ref } : undefined);
  }

  if (event === "pointer") pointedIn(frame, data as Events["pointer"]);

  if (event === "select") {
    leaveControl();
    const { ref, add } = data as Events["select"];
    select(ref ? { frame, ...ref } : undefined, add);
  }

  if (event === "drag") {
    const drag = data as Events["drag"];
    if (drag.phase === "start") leaveControl();
    dragged(frame, drag);
  }

  if (event === "menu") {
    leaveControl();
    void openInPage(frame, pointerAt(frame, data as Events["menu"]));
  }

  if (event === "boxes") setBoxes(frame, data as Events["boxes"]);

  if (event === "scroll") setScroll(frame, data as Events["scroll"]);

  if (event === "key") {
    const key = data as Events["key"];
    if (key.type === "keydown") onKeyDown(key);
    else onKeyUp(key);
  }

  if (event === "files") filesCame();

  if (event === "pan") {
    const { dx, dy } = data as Events["pan"];
    pan(dx, dy);
  }

  if (event === "wheel") {
    const { deltaY, ...point } = data as Events["wheel"];
    const { clientX, clientY } = pointerAt(frame, point);

    zoomByWheel(clientX, clientY, deltaY);
  }
}

function hear(event: MessageEvent) {
  const frame = frameOf(event);
  if (!frame) return;

  if (isReply(event.data)) answer(event.data);
  else if (isNotice(event.data)) heard(frame, event.data);
}

export function connect() {
  window.addEventListener("message", hear);

  createRoot(() => {
    followSelection();
    followPeople();

    const readyFrame = () => {
      const frame = layerFrame();
      return frame !== undefined && isReady(frame) ? frame : undefined;
    };
    createEffect(readyFrame, (frame) => {
      if (frame) void refreshLayers(frame);
    });

    createEffect(chords, (now) => {
      for (const frame of documents.keys()) tell(frame, "keys", { chords: now });
    });
  });
}
