import { createResource, For, Show } from "solid-js";
import type { ElementData, RuleData, StyleData } from "../../../src/protocol.ts";
import { run } from "../api.ts";
import { Field } from "../parts/Field.tsx";
import { apply, revision, setNotice } from "../state/edits.ts";
import { countOf, nodeOf, selected, type Target } from "../state/selection.ts";
import { Classes } from "./Classes.tsx";
import { rulesOf, sameRule } from "./matched.ts";
import { Rule } from "./Rule.tsx";
import { Structure } from "./Structure.tsx";
import { Style } from "./Style.tsx";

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

      <div class="mt-2 flex gap-2">
        <button
          class="rounded border border-line px-2 py-1 hover:border-muted"
          title="Ctrl+D"
          onClick={() => void apply("element.duplicate", { at: props.target.at })}
        >
          Duplicar
        </button>
        <button
          class="rounded border border-line px-2 py-1 hover:border-muted"
          title="Supr"
          onClick={() => void apply("element.remove", { at: props.target.at })}
        >
          Eliminar
        </button>
        <button
          class="rounded border border-line px-2 py-1 hover:border-muted"
          title="Alt+↑"
          onClick={() => void apply("element.move", { at: props.target.at, place: "earlier" })}
        >
          Subir
        </button>
        <button
          class="rounded border border-line px-2 py-1 hover:border-muted"
          title="Alt+↓"
          onClick={() => void apply("element.move", { at: props.target.at, place: "later" })}
        >
          Bajar
        </button>
      </div>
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

// What the source states about one element. `rules` are the project's rules
// that style it; `style` is absent when nothing lienzo edits styles it.
type Read = { at: string; data: ElementData; rules: RuleData[]; style?: StyleData };

function Details(props: { target: Target; read: Read }) {
  const data = () => props.read.data;

  return (
    <>
      <Heading target={props.target} tag={data().tag} />
      <Structure at={props.target.at} />

      <Show when={data().text !== null}>
        <Text at={props.target.at} text={data().text ?? ""} />
      </Show>

      <Show
        when={data().classes !== null}
        fallback={
          <Show when={props.read.rules.length === 0}>
            <Computed />
          </Show>
        }
      >
        <Classes at={props.target.at} list={data().classes ?? ""} />
      </Show>

      <For each={props.read.rules}>{(rule) => <Rule rule={rule} />}</For>

      <Show when={props.read.style}>
        {(style) => <Style target={props.target} style={style()} rules={props.read.rules} />}
      </Show>
    </>
  );
}

// The static resolver names a CSS module rule where the page has no source
// maps, as under Next. A class that is not one CSS module class is no error.
async function moduleRuleOf(at: string): Promise<RuleData[]> {
  const result = await run("rule.get", { at });

  return result.ok ? [result.data as RuleData] : [];
}

async function rulesFor(target: Target, classes: string | null): Promise<RuleData[]> {
  const node = nodeOf(target);
  const [found, module] = await Promise.all([
    node ? rulesOf(node) : [],
    classes === null ? moduleRuleOf(target.at) : [],
  ]);
  const known = (rule: RuleData) => found.some((other) => sameRule(other, rule));

  return [...found, ...module.filter((rule) => !known(rule))];
}

// Refused when neither Tailwind nor a CSS module class styles the element.
// The style section then writes the last rule outside any condition that the
// page holds for it, which wins over the others when their selectors are as
// specific.
async function styleOf(at: string, rules: RuleData[]): Promise<StyleData | undefined> {
  const result = await run("style.get", { at });
  if (result.ok) return result.data as StyleData;

  const last = rules.filter((rule) => rule.condition === "").at(-1);

  return last && { source: "rule", file: last.file, selector: last.selector, declarations: [] };
}

async function read(target: Target): Promise<Read | undefined> {
  const { at } = target;
  const result = await run("element.get", { at });
  if (!result.ok) {
    setNotice(result.reason);
    return undefined;
  }

  const data = result.data as ElementData;
  const rules = await rulesFor(target, data.classes);

  return { at, data, rules, style: await styleOf(at, rules) };
}

// Shows the selected element as its source states it, and edits that source.
export function Inspector() {
  // The source is read again after each edit, so the panel never shows a
  // class list the file does not hold.
  const wanted = () => {
    const target = selected();

    return target && { target, revision: revision() };
  };
  const [answer] = createResource(wanted, ({ target }) => read(target));

  // `latest` keeps the last answer on screen while an edit is read back. An
  // answer for another element is not shown: its fields would write here.
  const shown = () => {
    const last = answer.latest;

    return last && last.at === selected()?.at ? last : undefined;
  };

  return (
    <aside class="z-20 w-72 shrink-0 overflow-y-auto border-l border-line bg-panel" data-inspector>
      <Show
        when={selected()}
        fallback={<p class="px-3 py-4 text-muted">Elige un elemento en un marco para editarlo.</p>}
      >
        {(target) => (
          <Show when={shown()}>{(read) => <Details target={target()} read={read()} />}</Show>
        )}
      </Show>
    </aside>
  );
}
