import { createResource, For, Show } from "solid-js";
import type { ElementData } from "../../src/protocol.ts";
import { run } from "./api.ts";
import { countOf, revision, selected, setNotice, setRevision, type Target } from "./state.ts";

type Scale = { label: string; prefix: string; steps: string[] };

const scales: Scale[] = [
  { label: "Relleno", prefix: "p", steps: ["0", "1", "2", "3", "4", "6", "8", "12"] },
  { label: "Separación", prefix: "gap", steps: ["0", "1", "2", "3", "4", "6", "8"] },
  { label: "Texto", prefix: "text", steps: ["xs", "sm", "base", "lg", "xl", "2xl", "4xl"] },
  { label: "Radio", prefix: "rounded", steps: ["none", "sm", "md", "lg", "xl", "full"] },
];

async function apply(name: string, params: Record<string, string>) {
  const result = await run(name, params);
  setNotice(result.ok ? undefined : result.reason);
  setRevision((count) => count + 1);
}

function Field(props: { label: string; children: unknown }) {
  return (
    <section class="border-b border-line px-3 py-3">
      <h2 class="mb-2 text-muted" style={{ "font-size": "11px" }}>
        {props.label}
      </h2>
      {props.children as never}
    </section>
  );
}

function Classes(props: { target: Target; list: string }) {
  const classes = () => props.list.split(/\s+/).filter(Boolean);
  const set = (name: string) => apply("class.set", { at: props.target.at, class: name });
  const remove = (name: string) => apply("class.remove", { at: props.target.at, class: name });
  let input!: HTMLInputElement;

  return (
    <>
      <For each={scales}>
        {(scale) => (
          <Field label={scale.label}>
            <div class="flex flex-wrap gap-1">
              <For each={scale.steps}>
                {(step) => {
                  const name = `${scale.prefix}-${step}`;
                  const active = () => classes().includes(name);
                  return (
                    <button
                      class="min-w-7 rounded border px-1.5 py-1 font-mono"
                      classList={{
                        "border-accent bg-accent text-white": active(),
                        "border-line hover:border-muted": !active(),
                      }}
                      style={{ "font-size": "11px" }}
                      aria-pressed={active()}
                      title={name}
                      onClick={() => (active() ? remove(name) : set(name))}
                    >
                      {step}
                    </button>
                  );
                }}
              </For>
            </div>
          </Field>
        )}
      </For>
      <Field label="Clases">
        <div class="mb-2 flex flex-wrap gap-1">
          <For each={classes()}>
            {(name) => (
              <span
                class="flex items-center gap-1 rounded bg-line/70 py-0.5 pr-1 pl-1.5 font-mono"
                style={{ "font-size": "11px" }}
              >
                {name}
                <button
                  class="text-muted hover:text-ink"
                  title={`Quitar ${name}`}
                  onClick={() => remove(name)}
                >
                  ×
                </button>
              </span>
            )}
          </For>
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const name = input.value.trim();
            if (!name) return;
            input.value = "";
            void set(name);
          }}
        >
          <input
            ref={input}
            name="class"
            placeholder="Añadir clase, por ejemplo md:p-8"
            autocomplete="off"
            spellcheck={false}
            class="w-full rounded border border-line bg-white px-2 py-1.5 font-mono outline-none focus:border-accent"
            style={{ "font-size": "12px" }}
          />
        </form>
      </Field>
    </>
  );
}

function Details(props: { target: Target; data: ElementData }) {
  const repeats = () => countOf(props.target);
  return (
    <>
      <section class="border-b border-line px-3 py-3">
        <div class="font-mono" style={{ "font-size": "13px" }}>
          &lt;{props.data.tag}&gt;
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
      <Show when={props.data.text !== null}>
        <Field label="Texto del elemento">
          <textarea
            name="text"
            rows={2}
            class="w-full resize-none rounded border border-line bg-white px-2 py-1.5 outline-none focus:border-accent"
            value={props.data.text ?? ""}
            onChange={(event) =>
              apply("text.set", { at: props.target.at, text: event.currentTarget.value })
            }
          />
        </Field>
      </Show>
      <Show
        when={props.data.classes !== null}
        fallback={
          <p class="px-3 py-3 text-muted">
            El código calcula las clases de este elemento, así que no hay un texto único que
            cambiar. Pide el cambio a un agente con esta ubicación.
          </p>
        }
      >
        <Classes target={props.target} list={props.data.classes ?? ""} />
      </Show>
    </>
  );
}

export function Inspector() {
  const [data] = createResource(
    () => {
      const target = selected();
      return target && { at: target.at, revision: revision() };
    },
    async ({ at }) => {
      const result = await run("element.get", { at });
      if (!result.ok) setNotice(result.reason);
      return result.ok ? (result.data as ElementData) : undefined;
    },
  );

  return (
    <aside class="z-20 w-72 shrink-0 overflow-y-auto border-l border-line bg-panel" data-inspector>
      <Show
        when={selected()}
        fallback={<p class="px-3 py-4 text-muted">Elige un elemento en un marco para editarlo.</p>}
      >
        {(target) => (
          // `latest` keeps the last answer on screen while the next one loads.
          <Show when={data.latest}>
            {(loaded) => <Details target={target()} data={loaded()} />}
          </Show>
        )}
      </Show>
    </aside>
  );
}
