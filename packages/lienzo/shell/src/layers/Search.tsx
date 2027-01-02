import { createEffect, Show } from "solid-js";
import { isSearchingLayers, setIsSearchingLayers } from "../state/frames/layers.ts";

type SearchProps = {
  value: string;
  matches: number;
  onInput(value: string): void;
  onEnter(firstMatch?: boolean): void;
};

export function Search(props: SearchProps) {
  let field: HTMLInputElement | undefined;

  createEffect(isSearchingLayers, (isAsked) => {
    if (!isAsked) return;

    field?.focus();
    field?.select();
    setIsSearchingLayers(false);
  });

  function keyDown(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (!["Escape", "Enter", "ArrowDown"].includes(event.key)) return;

    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Escape") {
      if (props.value) props.onInput("");
      else {
        field?.blur();
        props.onEnter();
      }
    } else props.onEnter(event.key === "Enter");
  }

  return (
    <div class="shrink-0 px-3 pb-2">
      <label class="block">
        <span class="mb-1 block text-small text-muted">Search layers</span>
        <input
          ref={field}
          type="search"
          class="field text-base lg:text-small"
          placeholder="Tag, text, component or file"
          autocomplete="off"
          spellcheck="false"
          value={props.value}
          onInput={(event) => props.onInput(event.currentTarget.value)}
          onKeyDown={keyDown}
        />
      </label>
      <Show when={props.value.trim()}>
        <output class="mt-2 block text-small text-muted" aria-live="polite">
          {props.matches === 0
            ? "No matches. Try another search."
            : `${props.matches} ${props.matches === 1 ? "match" : "matches"}`}
        </output>
      </Show>
    </div>
  );
}
