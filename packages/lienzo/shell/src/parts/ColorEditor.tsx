import {
  createMemo,
  createSignal,
  createUniqueId,
  flush,
  For,
  onCleanup,
  Show,
  untrack,
} from "solid-js";
import {
  contrastOn,
  inSrgb,
  notationOf,
  notations,
  preferredNotation,
  readColor,
  writeColor,
  type Color,
  type Notation,
} from "./color.ts";
import { ColorControls } from "./ColorControls.tsx";
import { ColorSwatch } from "./ColorSwatch.tsx";
import { colorBranches, replaceBranch, resolveColor, type ColorToken } from "./colorValue.ts";
import { previewColor } from "./colorPreview.ts";
import type { Trial, ValueFieldProps } from "./ValueField.tsx";
import styles from "./ColorEditor.module.css";

type EyeDropperWindow = Window & {
  EyeDropper?: new () => {
    open: (options: { signal: AbortSignal }) => Promise<{ sRGBHex: string }>;
  };
};

const CLEAR: Color = { mode: "rgb", r: 0, g: 0, b: 0, alpha: 0 };

export type ColorEditorProps = {
  value: string;
  tokens: ColorToken[];
  background?: string;
  set: ValueFieldProps["set"];
  attempt?: () => Trial | undefined;
  close: () => void;
};

export function ColorEditor(props: ColorEditorProps) {
  const valueId = createUniqueId();
  const searchId = createUniqueId();

  const preferred = () =>
    preferredNotation(props.tokens.flatMap((token) => colorBranches(token.value)));
  const [draft, setDraft] = createSignal(untrack(() => props.value));
  const [branch, setBranch] = createSignal(0);
  const resolved = () => resolveColor(draft(), props.tokens);
  const branchValue = () => colorBranches(resolved())[branch()] ?? "transparent";
  // A branch such as `currentcolor` has no colour of its own to start from.
  const branchColor = () => previewColor(branchValue()) ?? CLEAR;
  const [color, setColor] = createSignal<Color>(untrack(branchColor));
  const [notation, setNotation] = createSignal<Notation>(
    untrack(() => notationOf(colorBranches(props.value)[0] ?? "") ?? preferred()),
  );

  const [search, setSearch] = createSignal("");
  const [problem, setProblem] = createSignal("");
  const [sampling, setSampling] = createSignal(false);
  const filtered = createMemo(() =>
    props.tokens.filter((token) =>
      `${token.name} ${token.value}`.toLowerCase().includes(search().toLowerCase()),
    ),
  );
  const contrast = () =>
    props.background && colorBranches(resolved()).length === 1
      ? contrastOn(color(), props.background)
      : undefined;

  const EyeDropper = (window as EyeDropperWindow).EyeDropper;
  let samplingController: AbortController | undefined;
  let trial: Trial | undefined;
  let before: { value: string; color: Color; notation: Notation } | undefined;
  let lastWrite = 0;

  function cancel() {
    trial?.drop();
    trial = undefined;
    if (!before) return;
    setDraft(before.value);
    setColor(before.color);
    setNotation(before.notation);
    before = undefined;
  }

  onCleanup(() => {
    trial?.drop();
    samplingController?.abort();
  });

  function begin() {
    cancel();
    flush();
    setProblem("");
    before = { value: draft(), color: color(), notation: notation() };
    trial = props.attempt?.();
  }

  async function end() {
    if (!before) return;
    // A step too small for the notation has nothing to write, and the colour
    // keeps it: near black, several of them make the next hex value.
    if (before.value === draft()) {
      before.color = color();
      return cancel();
    }

    const restore = before;
    const held = trial;
    const value = draft();
    const write = ++lastWrite;
    before = undefined;
    trial = undefined;

    const result = await Promise.resolve(held ? held.keep(value) : props.set(value)).catch(() => ({
      ok: false,
    }));
    if (write !== lastWrite || result === undefined || result.ok) return;

    setDraft(restore.value);
    setColor(restore.color);
    setNotation(restore.notation);
    setProblem("The colour could not be written. Your previous colour is kept. Try again.");
  }

  function change(next: Color) {
    setColor(next);
    const source = colorBranches(draft()).length === 2 ? draft() : resolved();
    const value = replaceBranch(source, branch(), writeColor(next, notation()));
    setDraft(value);
    trial?.show(value);
    // One key press begins, changes and ends, and the end reads what changed.
    flush();
  }

  function chooseBranch(index: number) {
    cancel();
    setBranch(index);
    flush();
    setColor(branchColor());
    setNotation(notationOf(colorBranches(draft())[index] ?? "") ?? preferred());
  }

  function chooseNotation(next: Notation) {
    begin();
    setNotation(next);
    flush();
    change(color());
    void end();
  }

  function chooseValue(value: string) {
    const resolvedValue = resolveColor(value, props.tokens);
    const first = previewColor(colorBranches(resolvedValue)[0] ?? "");
    if (!first || !colorBranches(resolvedValue).every((one) => previewColor(one))) {
      setProblem("Enter a colour or a project colour token.");
      return;
    }

    begin();
    setDraft(value.trim());
    setBranch(0);
    setColor(first);
    setNotation(notationOf(colorBranches(value)[0] ?? "") ?? preferred());
    trial?.show(value.trim());
    flush();
    void end();
  }

  async function sample() {
    if (!EyeDropper) return;
    samplingController = new AbortController();
    setSampling(true);
    setProblem("");
    try {
      const picked = await new EyeDropper().open({ signal: samplingController.signal });
      begin();
      change(readColor(picked.sRGBHex)!);
      await end();
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setProblem("The screen colour could not be read. Try again or enter a colour.");
      }
    } finally {
      setSampling(false);
    }
  }

  return (
    <div class={styles.editor}>
      <div class={styles.heading}>
        <span class={styles.current}>
          <ColorSwatch value={resolved()} />
          Colour
        </span>
        <button type="button" class={styles.close} onClick={props.close}>
          Close
        </button>
      </div>

      <Show when={colorBranches(resolved()).length === 2}>
        <fieldset class={styles.schemes} aria-label="Colour scheme">
          <For each={["Light", "Dark"]}>
            {(name, index) => (
              <button
                type="button"
                class={styles.scheme}
                aria-pressed={branch() === index() ? "true" : "false"}
                onClick={() => chooseBranch(index())}
              >
                {name}
              </button>
            )}
          </For>
        </fieldset>
      </Show>

      <ColorControls
        color={color()}
        begin={begin}
        change={change}
        end={() => void end()}
        cancel={cancel}
      />

      <div class={styles.valueRow}>
        <label class={styles.format}>
          Notation
          <select
            class={`select ${styles.notation}`}
            value={notation()}
            onChange={(event) => chooseNotation(event.currentTarget.value as Notation)}
          >
            <For each={notations}>
              {(name) => <option value={name}>{name.toUpperCase()}</option>}
            </For>
          </select>
        </label>
        <label class={styles.value} for={valueId}>
          Value
          <input
            id={valueId}
            class={`field font-mono ${styles.input}`}
            value={draft()}
            aria-invalid={problem() ? "true" : "false"}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                chooseValue(event.currentTarget.value);
              }
              if (event.key === "Escape") event.currentTarget.value = draft();
            }}
            onBlur={(event) => {
              if (event.currentTarget.value !== draft()) chooseValue(event.currentTarget.value);
            }}
          />
        </label>
      </div>

      <Show when={!inSrgb(color())}>
        <p class={styles.note}>
          Outside sRGB
          {notation() === "oklch" ? " · kept in OKLCH" : " · use OKLCH to keep this colour"}
        </p>
      </Show>
      <Show when={contrast()}>
        {(ratio) => (
          <p class={styles.note}>
            {ratio().toFixed(2)}:1 · {ratio() >= 7 ? "AAA" : ratio() >= 4.5 ? "AA" : "Below AA"} for
            normal text
          </p>
        )}
      </Show>
      <Show when={problem()}>
        <p class={styles.problem} role="alert">
          {problem()}
        </p>
      </Show>
      <Show when={EyeDropper}>
        <button type="button" class="button" disabled={sampling()} onClick={() => void sample()}>
          {sampling() ? "Picking screen colour…" : "Pick screen colour"}
        </button>
      </Show>

      <Show when={props.tokens.length > 0}>
        <div class={styles.tokens}>
          <span>Project colours</span>
          <Show when={props.tokens.length > 12}>
            <label class={styles.search} for={searchId}>
              Search colours
              <input
                id={searchId}
                class={`field ${styles.input}`}
                type="search"
                value={search()}
                onInput={(event) => setSearch(event.currentTarget.value)}
              />
            </label>
          </Show>
          <div class={styles.list}>
            <For each={filtered()}>
              {(token) => (
                <button
                  type="button"
                  class={styles.token}
                  title={`${token.name}: ${token.value}`}
                  aria-pressed={draft() === `var(${token.name})` ? "true" : "false"}
                  onClick={() => chooseValue(`var(${token.name})`)}
                >
                  <ColorSwatch value={resolveColor(token.value, props.tokens)} />
                  <span class={styles.tokenName}>{token.name}</span>
                  <Show when={draft() === `var(${token.name})`}>
                    <span>Selected</span>
                  </Show>
                </button>
              )}
            </For>
            <Show when={filtered().length === 0}>
              <p class={styles.note}>No colours match. Change the search.</p>
            </Show>
          </div>
        </div>
      </Show>
    </div>
  );
}
