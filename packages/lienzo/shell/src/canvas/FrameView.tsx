import { X } from "lucide";
import { Icon } from "../parts/Icon.tsx";
import { createMemo, createSignal, onCleanup, Show, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { openForFrame } from "../state/frames/contextMenu.ts";
import { removeFrames, surfaces, type Frame } from "../state/frames/frames.ts";
import { dragFrame } from "../state/gestures/frame-drag.ts";
import { isGesturing } from "../state/gestures/gesture.ts";
import { selectedFrames, selectFrame } from "../state/frames/selection.ts";
import { forget } from "../state/hearing.ts";
import { isLive } from "../state/features/live.ts";
import { pictureOf } from "../state/features/pictures.ts";
import { hasLoaded, isReady } from "../state/frames/ready.ts";
import { DATA_NAMES } from "../state/features/states.ts";
import { pastOn } from "../state/features/steps.ts";
import { restedZoom } from "../state/frames/tier.ts";
import { view } from "../state/frames/view.ts";
import { LivePage } from "./LivePage.tsx";
import { Loading } from "./Loading.tsx";
import { PastPage } from "./PastPage.tsx";
import { Picture } from "./Picture.tsx";
import { Edges, Size } from "./Size.tsx";
import { Theme } from "./Theme.tsx";
import { Versions } from "./Versions.tsx";
import styles from "./FrameView.module.css";

// As wide on the screen as its frame. A new width lays the text out again, so
// while the canvas zooms out the head is cut to size instead.
function Head(props: { frame: Frame; children: JSX.Element }) {
  const width = () => props.frame.width * restedZoom();
  const excess = () => width() - props.frame.width * view().zoom;

  return (
    <div
      class={`${styles.head} text-small`}
      style={{
        width: `${width()}px`,
        "clip-path": excess() > 0 ? `inset(-100vh ${excess()}px 0 0)` : undefined,
        transform: `scale(${1 / view().zoom})`,
        "transform-origin": "0 100%",
      }}
    >
      {props.children}
    </div>
  );
}

// The page of a frame while it runs, and otherwise a picture of it.
function Surface(props: { frame: Frame }) {
  const id = untrack(() => props.frame.id);
  const [isPictured, setIsPictured] = createSignal(false);

  const runs = createMemo(() => isLive(id));

  // The picture of the frame as it was stands until the next one is drawn.
  const picture = createMemo<string | null | undefined>((last) => {
    const now = pictureOf(props.frame);
    return now === undefined ? last : now;
  });

  // A page that has drawn goes once its picture can take its place.
  const hasPage = createMemo<boolean>((had = false) => {
    if (runs()) return true;
    return had && isReady(id) && picture() !== null && !isPictured();
  });

  onCleanup(() => {
    surfaces.delete(id);
    forget(id);
  });

  return (
    <div
      ref={(element) => surfaces.set(id, element)}
      class={styles.surface}
      style={{ width: `${props.frame.width}px`, height: `${props.frame.height}px` }}
    >
      <Show when={hasPage()}>
        <LivePage frame={props.frame} />
      </Show>

      <Show when={!(runs() && isReady(id)) && picture()}>
        {(source) => (
          <Picture frame={id} source={source()} isWaking={runs()} onShown={setIsPictured} />
        )}
      </Show>

      <Show when={!isReady(id) && !isPictured() && !(hasPage() && hasLoaded(id))}>
        <Loading path={props.frame.path} hasFailed={!runs() && picture() === null} />
      </Show>

      <Show when={pastOn(id)}>{(past) => <PastPage past={past()} />}</Show>
    </div>
  );
}

export function FrameView(props: { frame: Frame }) {
  const isSelected = () => selectedFrames().includes(props.frame.id);

  // What sets the frame apart from another of the same page and size.
  const stateName = () => {
    const { data, flow, theme } = props.frame;

    return [flow?.id, data && DATA_NAMES[data.as], theme].filter(Boolean).join(", ");
  };

  return (
    <div
      class={`${styles.frame} group`}
      data-frame={props.frame.id}
      data-frame-selected={isSelected() ? "" : undefined}
      style={{
        left: `${props.frame.x}px`,
        top: `${props.frame.y}px`,
        "outline-width": isSelected() ? `${2 / view().zoom}px` : undefined,
      }}
    >
      <Head frame={props.frame}>
        <Versions frame={props.frame} />
        <div
          class={`${styles.bar} text-muted`}
          onContextMenu={(event) => {
            event.preventDefault();
            openForFrame(props.frame.id, event);
          }}
        >
          <button
            type="button"
            class={styles.name}
            data-frame-name
            title={`Select frame ${props.frame.path} ${props.frame.width} × ${props.frame.height}`}
            aria-pressed={isSelected() ? "true" : "false"}
            onPointerDown={(event) => dragFrame(event, props.frame.id)}
            onClick={(event) => {
              if (event.detail === 0 && !isSelected()) selectFrame(props.frame.id, event.shiftKey);
            }}
          >
            <span class={styles.path}>{props.frame.path}</span>{" "}
            <Show when={stateName()}>
              <span class={styles.state}>{stateName()}</span>
            </Show>{" "}
            <span class={styles.size}>
              {props.frame.width} × {props.frame.height}
            </span>
          </button>
        </div>

        <div class={styles.controls} hidden={isGesturing()}>
          <Size frame={props.frame} />
          <button
            type="button"
            class={styles.remove}
            title="Remove frame"
            aria-label="Remove frame"
            onClick={() => removeFrames([props.frame.id])}
          >
            <Icon icon={X} size={13} />
          </button>
          <Theme frame={props.frame} />
        </div>
      </Head>

      <div class="relative">
        <Surface frame={props.frame} />
        <Edges frame={props.frame} />
      </div>
    </div>
  );
}
