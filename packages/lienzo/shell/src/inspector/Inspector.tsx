import { createMemo, createResource, For, Show } from "solid-js";
import type { ElementData, RuleData, StyleData } from "../../../src/protocol.ts";
import { run } from "../api.ts";
import { Field } from "../parts/Field.tsx";
import { apply, revision, setNotice } from "../state/edits.ts";
import { layersOf, pageChanges, pathTo } from "../state/layers.ts";
import { ask } from "../state/pages.ts";
import { selected, type Target } from "../state/selection.ts";
import { Classes } from "./Classes.tsx";
import { ruleKey, rulesOf, sameRule } from "./matched.ts";
import { Rule } from "./Rule.tsx";
import { State } from "./State.tsx";
import { Structure } from "./Structure.tsx";
import { Style } from "./Style.tsx";

function Heading(props: { target: Target; tag: string }) {
  const [count] = createResource(
    () => ({ target: props.target, page: pageChanges() }),
    ({ target }) => ask(target.frame, "count", { at: target.at }).catch(() => 0),
  );
  const repeats = () => count.latest ?? 0;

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
        class="w-full resize-none rounded border border-line bg-raised px-2 py-1.5 outline-none focus:border-accent"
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

// What the source states about one element. `module` is the CSS module rule
// the static resolver names, as under Next, where the page has no source maps.
// `style` is absent when style.get refuses.
type Read = { at: string; data: ElementData; module: RuleData[]; style?: StyleData };

// When neither Tailwind nor a CSS module class styles the element, the style
// section writes the last rule outside any condition that the page holds for
// it, which wins over the others when their selectors are as specific.
function lastPlainRule(rules: RuleData[]): StyleData | undefined {
  const last = rules.filter((rule) => rule.condition === "").at(-1);

  return last && { source: "rule", file: last.file, selector: last.selector, declarations: [] };
}

// `page` are the rules the page applies to the element.
function Details(props: { target: Target; read: Read; page: RuleData[] }) {
  const data = () => props.read.data;
  const rules = createMemo(() => {
    const found = props.page;
    const known = (rule: RuleData) => found.some((other) => sameRule(other, rule));

    return [...found, ...props.read.module.filter((rule) => !known(rule))];
  });
  const style = () => props.read.style ?? lastPlainRule(rules());

  return (
    <>
      <Heading target={props.target} tag={data().tag} />
      <Structure at={props.target.at} />
      <State target={props.target} />

      <Show when={data().text !== null}>
        <Text at={props.target.at} text={data().text ?? ""} />
      </Show>

      <Show
        when={data().classes !== null}
        fallback={
          <Show when={rules().length === 0}>
            <Computed />
          </Show>
        }
      >
        <Classes at={props.target.at} list={data().classes ?? ""} />
      </Show>

      {/* Keyed by the rule, so a read that changes its declarations keeps the
          fields being typed in. */}
      <For each={rules().map(ruleKey)}>
        {(key) => <Rule rule={rules().find((rule) => ruleKey(rule) === key)!} />}
      </For>

      <Show when={style()}>
        {(style) => <Style target={props.target} style={style()} rules={rules()} />}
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

async function styleOf(at: string): Promise<StyleData | undefined> {
  const result = await run("style.get", { at });

  return result.ok ? (result.data as StyleData) : undefined;
}

async function read(at: string): Promise<Read | undefined> {
  const result = await run("element.get", { at });
  if (!result.ok) {
    setNotice(result.reason);
    return undefined;
  }

  const data = result.data as ElementData;
  const [module, style] = await Promise.all([
    data.classes === null ? moduleRuleOf(at) : [],
    styleOf(at),
  ]);

  return { at, data, module, style };
}

// `latest` keeps the last answer on screen while it is read again. An answer
// for another element is not shown: its fields would write here.
function current<T extends { at: string }>(answer: { latest: T | undefined }): T | undefined {
  const last = answer.latest;

  return last && last.at === selected()?.at ? last : undefined;
}

const SEEN = ["display", "width", "height", "color", "background-color", "font-size"];

// An element the source does not stamp: the page's values for it, to read.
function PageOnly(props: { target: Target }) {
  const [values] = createResource(
    () => ({ target: props.target, page: pageChanges() }),
    ({ target }) =>
      ask(target.frame, "computed", { ref: target, properties: SEEN }).catch(() => null),
  );
  const tag = () => pathTo(layersOf(props.target.frame), props.target).at(-1)?.tag ?? "elemento";

  return (
    <section class="px-3 py-3" data-page-only>
      <div class="font-mono" style={{ "font-size": "13px" }}>
        &lt;{tag()}&gt;
      </div>
      <p class="mt-1 text-muted">
        Ninguna línea del código de este proyecto dibuja este elemento (lo dibuja una biblioteca, o
        la página no es parte del proyecto), así que solo se puede leer.
      </p>
      <dl class="mt-2 font-mono" style={{ "font-size": "11px" }}>
        <For each={Object.entries(values.latest ?? {})}>
          {([name, value]) => (
            <div class="flex justify-between gap-2">
              <dt class="text-muted">{name}</dt>
              <dd class="truncate">{value}</dd>
            </div>
          )}
        </For>
      </dl>
    </section>
  );
}

// Shows the selected element as its source states it, and edits that source.
export function Inspector() {
  // The source is read again after each edit and each write to a file it
  // read, so the panel never shows a class list the file does not hold.
  const [answer] = createResource(
    () => {
      const target = selected();
      return target?.at ? { at: target.at, revision: revision() } : undefined;
    },
    ({ at }) => read(at),
  );

  // The page's rules are read again whenever the page changes too: a hot
  // update swaps a stylesheet, and a read in between misses its rules.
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
      <Show
        when={selected()}
        fallback={<p class="px-3 py-4 text-muted">Elige un elemento en un marco para editarlo.</p>}
      >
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
