import { createResource, Show } from "solid-js";
import type { ElementData } from "../../../src/protocol.ts";
import { run } from "../api.ts";
import { Field } from "../parts/Field.tsx";
import { apply, revision, setNotice } from "../state/edits.ts";
import { countOf, selected, type Target } from "../state/selection.ts";
import { Classes } from "./Classes.tsx";

function Heading(props: { target: Target; tag: string }) {
  const repeats = () => countOf(props.target);

  return (
    <section class="border-b border-line px-3 py-3">
      <div class="font-mono" style={{ "font-size": "13px" }}>
        &lt;{props.tag}&gt;
      </div>

      <div class="mt-1 font-mono break-all text-muted" style={{ "font-size": "11px" }}>
        {props.target.at}
      </div>

      <Show when={repeats() > 1}>
        <p class="mt-2 text-muted">
          Esta etiqueta se dibuja {repeats()} veces aquí. Un cambio las alcanza a todas.
        </p>
      </Show>
    </section>
  );
}

function Text(props: { at: string; text: string }) {
  return (
    <Field label="Texto del elemento">
      <textarea
        name="text"
        rows={2}
        class="w-full resize-none rounded border border-line bg-white px-2 py-1.5 outline-none focus:border-accent"
        value={props.text}
        onChange={(event) => apply("text.set", { at: props.at, text: event.currentTarget.value })}
      />
    </Field>
  );
}

function Computed() {
  return (
    <p class="px-3 py-3 text-muted">
      El código calcula las clases de este elemento, así que no hay un texto único que cambiar. Pide
      el cambio a un agente con esta ubicación.
    </p>
  );
}

function Details(props: { target: Target; data: ElementData }) {
  return (
    <>
      <Heading target={props.target} tag={props.data.tag} />

      <Show when={props.data.text !== null}>
        <Text at={props.target.at} text={props.data.text ?? ""} />
      </Show>

      <Show when={props.data.classes !== null} fallback={<Computed />}>
        <Classes at={props.target.at} list={props.data.classes ?? ""} />
      </Show>
    </>
  );
}

type Read = { at: string; data: ElementData };

async function read(at: string): Promise<Read | undefined> {
  const result = await run("element.get", { at });
  if (!result.ok) setNotice(result.reason);

  return result.ok ? { at, data: result.data as ElementData } : undefined;
}

// Shows the selected element as its source states it, and edits that source.
export function Inspector() {
  // The source is read again after each edit, so the panel never shows a
  // class list the file does not hold.
  const wanted = () => {
    const target = selected();

    return target && { at: target.at, revision: revision() };
  };
  const [answer] = createResource(wanted, ({ at }) => read(at));

  // `latest` keeps the last answer on screen while an edit is read back. An
  // answer for another element is not shown: its fields would write here.
  const shown = () => {
    const last = answer.latest;

    return last && last.at === selected()?.at ? last.data : undefined;
  };

  return (
    <aside class="z-20 w-72 shrink-0 overflow-y-auto border-l border-line bg-panel" data-inspector>
      <Show
        when={selected()}
        fallback={<p class="px-3 py-4 text-muted">Elige un elemento en un marco para editarlo.</p>}
      >
        {(target) => (
          <Show when={shown()}>{(data) => <Details target={target()} data={data()} />}</Show>
        )}
      </Show>
    </aside>
  );
}
