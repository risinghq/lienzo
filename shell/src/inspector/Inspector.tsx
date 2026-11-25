import { createResource, Show } from "solid-js";
import type { ElementData, RuleData, StyleData } from "../../../src/protocol.ts";
import { run } from "../api.ts";
import { Field } from "../parts/Field.tsx";
import { apply, revision, setNotice } from "../state/edits.ts";
import { countOf, selected, type Target } from "../state/selection.ts";
import { Classes } from "./Classes.tsx";
import { Rule } from "./Rule.tsx";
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

// What the source states about one element. `rule` is the CSS module rule a
// computed class names, when it names one; `style` is absent when neither
// Tailwind nor a CSS module styles the element.
type Read = { at: string; data: ElementData; rule?: RuleData; style?: StyleData };

// A computed class: the CSS module rule it names, or the message that the code
// computes it.
function Module(props: { at: string; read: Read }) {
  return (
    <Show when={props.read.rule} fallback={<Computed />}>
      {(rule) => <Rule at={props.at} rule={rule()} />}
    </Show>
  );
}

function Details(props: { target: Target; read: Read }) {
  const data = () => props.read.data;

  return (
    <>
      <Heading target={props.target} tag={data().tag} />

      <Show when={data().text !== null}>
        <Text at={props.target.at} text={data().text ?? ""} />
      </Show>

      <Show
        when={data().classes !== null}
        fallback={<Module at={props.target.at} read={props.read} />}
      >
        <Classes at={props.target.at} list={data().classes ?? ""} />
      </Show>

      <Show when={props.read.style}>
        {(style) => <Style target={props.target} style={style()} />}
      </Show>
    </>
  );
}

// A class that is not one CSS module class is no error: `rule.get` refuses it
// and the panel says the code computes it.
async function ruleOf(at: string): Promise<RuleData | undefined> {
  const result = await run("rule.get", { at });

  return result.ok ? (result.data as RuleData) : undefined;
}

// Refused like `rule.get`: an element nothing styles has no style section.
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

  const [rule, style] = await Promise.all([
    data.classes === null ? ruleOf(at) : undefined,
    styleOf(at),
  ]);

  return { at, data, rule, style };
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
