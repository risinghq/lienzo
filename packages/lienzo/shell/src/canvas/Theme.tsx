import { createSignal, For, onCleanup } from "solid-js";
import { openInTheme, setTheme, type Frame } from "../state/frames/frames.ts";
import { STILL_BELOW_ZOOM } from "../state/frames/tier.ts";
import { themeChoices } from "../state/source/tokens.ts";
import { fitFrames } from "../state/frames/view.ts";

const SYSTEM = "";

function systemIsDark() {
  const query = matchMedia("(prefers-color-scheme: dark)");
  const [dark, setDark] = createSignal(query.matches);
  const change = () => setDark(query.matches);
  query.addEventListener("change", change);
  onCleanup(() => query.removeEventListener("change", change));

  return dark;
}

// Which theme the frame shows its page in, and a frame beside it in the other.
export function Theme(props: { frame: Frame }) {
  const dark = systemIsDark();
  const other = () =>
    (props.frame.theme ?? (dark() ? "dark" : "light")) === "dark" ? "light" : "dark";
  const quiet = () => (props.frame.theme ? "" : "opacity-0 focus-visible:opacity-100");

  return (
    <>
      <select
        aria-label="Theme"
        class={`rounded bg-transparent px-1 hover:bg-line group-focus-within:opacity-100 group-hover:opacity-100 ${quiet()}`}
        onChange={(event) => setTheme(props.frame.id, event.currentTarget.value || undefined)}
      >
        <option value={SYSTEM} selected={!props.frame.theme}>
          system theme
        </option>
        <For each={themeChoices()}>
          {(name) => (
            <option value={name} selected={name === props.frame.theme}>
              {name}
            </option>
          )}
        </For>
      </select>

      <button
        type="button"
        class="rounded px-1 opacity-0 hover:bg-line focus-visible:opacity-100 group-hover:opacity-100"
        title={`Open this page in ${other()} beside this frame`}
        onClick={() => {
          const opened = openInTheme(props.frame, other());
          queueMicrotask(() => fitFrames([props.frame.id, opened], STILL_BELOW_ZOOM));
        }}
      >
        Open in {other()}
      </button>
    </>
  );
}
