import { everywhere, setEverywhere } from "../state/writing.ts";

// Whether an edit holds from this frame's width up, or on every screen.
export function Reach(props: { narrow: string }) {
  const option = (wide: boolean, label: string) => (
    <button
      type="button"
      role="radio"
      aria-checked={everywhere() === wide ? "true" : "false"}
      class="min-h-6 flex-1 rounded px-1.5 py-0.5 text-small text-muted hover:text-ink aria-checked:bg-panel aria-checked:font-medium aria-checked:text-ink aria-checked:shadow-sm"
      onClick={() => setEverywhere(wide)}
    >
      {label}
    </button>
  );

  return (
    <div
      role="radiogroup"
      aria-label="Where it applies"
      title="Where a change of style applies"
      class="flex rounded-md bg-raised p-0.5"
    >
      {option(false, props.narrow)}
      {option(true, "All screens")}
    </div>
  );
}
