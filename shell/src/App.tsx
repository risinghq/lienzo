import { createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { project, redo, undo } from "./api.ts";
import { FrameView } from "./FrameView.tsx";
import { Inspector } from "./Inspector.tsx";
import { Overlay } from "./Overlay.tsx";
import {
  addFrame,
  frames,
  notice,
  pan,
  setNotice,
  setRevision,
  setSelected,
  setView,
  view,
  zoomAt,
} from "./state.ts";

const widths = [390, 768, 1280, 1536];

export function App() {
  let surface!: HTMLDivElement;
  let layer!: HTMLDivElement;
  const [name, setName] = createSignal("");
  const [holding, setHolding] = createSignal(false);

  function fit() {
    const room = surface.getBoundingClientRect();
    const zoom = Math.min(
      1,
      (room.width - 96) / layer.offsetWidth,
      (room.height - 96) / layer.offsetHeight,
    );
    setView({
      zoom,
      x: room.left + (room.width - layer.offsetWidth * zoom) / 2,
      y: room.top + (room.height - layer.offsetHeight * zoom) / 2,
    });
  }

  async function step(move: typeof undo) {
    const result = await move();
    setNotice(result.ok ? undefined : result.reason);
    setRevision((count) => count + 1);
  }

  // Frames send their keys here too, so a shortcut works wherever the pointer is.
  function onKey(event: KeyboardEvent) {
    const typing = (event.target as Element | null)?.closest("input, textarea");
    if (typing && event.view === window) return;
    if (event.key === "Escape") setSelected(undefined);
    if (event.key === " ") {
      event.preventDefault();
      setHolding(true);
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      void step(event.shiftKey ? redo : undo);
    }
  }

  function drag(event: PointerEvent) {
    const target = event.currentTarget as HTMLElement;
    target.setPointerCapture(event.pointerId);
    const move = (moved: PointerEvent) => pan(moved.movementX, moved.movementY);
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", () => target.removeEventListener("pointermove", move), {
      once: true,
    });
  }

  function wheel(event: WheelEvent) {
    event.preventDefault();
    if (event.ctrlKey || event.metaKey)
      zoomAt(event.clientX, event.clientY, Math.exp(-event.deltaY / 200));
    else pan(-event.deltaX, -event.deltaY);
  }

  const release = (event: KeyboardEvent) => event.key === " " && setHolding(false);

  onMount(() => {
    void project().then((info) => setName(info.name));
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", release);
    surface.addEventListener("wheel", wheel, { passive: false });
    fit();
  });
  onCleanup(() => {
    window.removeEventListener("keydown", onKey);
    window.removeEventListener("keyup", release);
  });

  let path!: HTMLInputElement;
  let width!: HTMLSelectElement;

  return (
    <div class="flex h-full flex-col">
      <header class="z-20 flex h-11 shrink-0 items-center gap-3 border-b border-line bg-panel px-3">
        <span class="font-semibold">lienzo</span>
        <span class="text-muted">{name()}</span>
        <form
          class="ml-6 flex items-center gap-1"
          onSubmit={(event) => {
            event.preventDefault();
            addFrame(path.value.trim() || "/", Number(width.value));
            queueMicrotask(fit);
          }}
        >
          <input
            ref={path}
            name="path"
            value="/"
            aria-label="Ruta de la página"
            spellcheck={false}
            class="w-40 rounded border border-line bg-white px-2 py-1 font-mono outline-none focus:border-accent"
            style={{ "font-size": "12px" }}
          />
          <select
            ref={width}
            name="width"
            aria-label="Ancho del marco"
            class="rounded border border-line bg-white px-1 py-1"
          >
            <For each={widths}>{(option) => <option value={option}>{option} px</option>}</For>
          </select>
          <button class="rounded border border-line px-2 py-1 hover:border-muted">
            Añadir marco
          </button>
        </form>
        <div class="ml-auto flex items-center gap-1">
          <button class="rounded px-2 py-1 hover:bg-line" title="Ctrl Z" onClick={() => step(undo)}>
            Deshacer
          </button>
          <button
            class="rounded px-2 py-1 hover:bg-line"
            title="Ctrl Mayús Z"
            onClick={() => step(redo)}
          >
            Rehacer
          </button>
          <button
            class="rounded px-2 py-1 font-mono hover:bg-line"
            title="Ajustar a la ventana"
            onClick={fit}
          >
            {Math.round(view().zoom * 100)}%
          </button>
        </div>
      </header>
      <div class="flex min-h-0 flex-1">
        <div
          ref={surface}
          class="relative min-w-0 flex-1 overflow-hidden"
          classList={{ "cursor-grab": holding() }}
          data-surface
          onPointerDown={(event) => {
            if (event.target !== event.currentTarget) return;
            setSelected(undefined);
            drag(event);
          }}
        >
          <div
            ref={layer}
            class="fixed top-0 left-0 flex w-max items-start gap-20"
            style={{
              transform: `translate(${view().x}px, ${view().y}px) scale(${view().zoom})`,
              "transform-origin": "0 0",
            }}
          >
            <For each={frames}>{(frame) => <FrameView frame={frame} onKey={onKey} />}</For>
          </div>
          <Show when={holding()}>
            <div class="fixed inset-0 z-10 cursor-grab" onPointerDown={drag} />
          </Show>
        </div>
        <Inspector />
      </div>
      <Overlay />
      <Show when={notice()}>
        {(text) => (
          <div
            role="status"
            class="fixed bottom-4 left-1/2 z-30 max-w-xl -translate-x-1/2 rounded bg-ink px-3 py-2 text-white"
          >
            {text()}
          </div>
        )}
      </Show>
    </div>
  );
}
