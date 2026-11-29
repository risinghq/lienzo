import { createResource, Show } from "solid-js";
import { Hint } from "../parts/Hint.tsx";
import { ask } from "../state/bridge.ts";
import { revision } from "../state/edits.ts";
import { pageChanges } from "../state/layers.ts";
import { selected } from "../state/selection.ts";
import { Details } from "./Details.tsx";
import { rulesOf } from "./matched.ts";
import { PageOnly } from "./PageOnly.tsx";
import { current, read } from "./read.ts";

export function Inspector() {
  const [answer] = createResource(
    () => {
      const target = selected();
      return target?.at ? { at: target.at, revision: revision() } : undefined;
    },
    ({ at }) => read(at),
  );

  const [found] = createResource(
    () => {
      const target = selected();
      return target?.at ? { target, revision: revision(), page: pageChanges() } : undefined;
    },
    async ({ target }) => {
      const applied = await ask(target.frame, "matched", { ref: target }).catch(() => null);
      return { at: target.at, rules: applied ? await rulesOf(applied) : [] };
    },
  );
  const shown = () => {
    const read = current(answer);
    const rules = current(found)?.rules;

    return read && rules && { read, rules };
  };

  return (
    <aside class="z-20 w-72 shrink-0 overflow-y-auto border-l border-line bg-panel" data-inspector>
      <Show when={selected()} fallback={<Hint>Select an element in a frame to edit it.</Hint>}>
        {(target) => (
          <Show when={target().at !== ""} fallback={<PageOnly target={target()} />}>
            <Show when={shown()}>
              {(shown) => <Details target={target()} read={shown().read} page={shown().rules} />}
            </Show>
          </Show>
        )}
      </Show>
    </aside>
  );
}
