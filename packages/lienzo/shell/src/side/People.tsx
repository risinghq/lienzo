import { createSignal, For, Show } from "solid-js";
import type { Person } from "../../../src/protocol.ts";
import { TextField } from "../parts/TextField.tsx";
import { colorOf, goTo, name, nameOf, others, placeOf, rename } from "../state/people.ts";
import styles from "./People.module.css";

const EDGE = 8;

// The header has room for these.
const MOST_FACES = 3;

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map(([first = ""]) => first.toUpperCase())
    .join("");

// The name stands beside it, or in the label of the button that holds it.
//
// The Avatar of the ui package brings the stylesheet of all its components,
// which draws a border around every button of the shell.
function Face(props: { person: Person }) {
  return (
    <span class={styles.face} style={{ "--person": colorOf(props.person) }} aria-hidden="true">
      {initialsOf(nameOf(props.person))}
    </span>
  );
}

function Row(props: { person: Person; close(): void }) {
  const place = () => placeOf(props.person);

  function go() {
    if (!place()) return;
    props.close();
    void goTo(props.person);
  }

  return (
    <button
      type="button"
      class={styles.row}
      aria-disabled={place() ? undefined : "true"}
      aria-label={
        place() ? `Go to ${nameOf(props.person)}` : `${nameOf(props.person)}, not on a page`
      }
      onClick={go}
    >
      <Face person={props.person} />
      <span class={styles.name}>{nameOf(props.person)}</span>
      <span class={styles.place}>{place()?.path ?? "Not on a page"}</span>
    </button>
  );
}

function List() {
  let button!: HTMLButtonElement;
  let popover!: HTMLDivElement;
  const [isOpen, setIsOpen] = createSignal(false);
  const close = () => popover.hidePopover();

  function toggled(event: ToggleEvent) {
    setIsOpen(event.newState === "open");
    if (event.newState !== "open") return;

    const { left, bottom } = button.getBoundingClientRect();
    popover.style.top = `${bottom + EDGE}px`;
    popover.style.left = `${Math.max(EDGE, Math.min(left, innerWidth - popover.offsetWidth - EDGE))}px`;
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        class={styles.faces}
        aria-label={`People, ${others().length} here with you`}
        aria-haspopup="dialog"
        aria-expanded={isOpen() ? "true" : "false"}
        onClick={() => popover.togglePopover({ source: button })}
      >
        <For each={others().slice(0, MOST_FACES)} keyed={({ id }) => id}>
          {(person) => <Face person={person()} />}
        </For>

        <Show when={others().length > MOST_FACES}>
          <span class={styles.more}>+{others().length - MOST_FACES}</span>
        </Show>
      </button>

      {/* A key typed here is not a command of the canvas. */}
      <div
        ref={popover}
        role="dialog"
        popover="auto"
        data-enter="scale"
        aria-label="People"
        class={`popover ${styles.list}`}
        onToggle={toggled}
        onKeyDown={(event) => event.stopPropagation()}
        onKeyUp={(event) => event.stopPropagation()}
      >
        <label class={styles.you}>
          <span>Your name</span>
          <TextField
            value={name()}
            maxlength={40}
            onChange={(event) => rename(event.currentTarget.value)}
          />
        </label>

        <For each={others()} keyed={({ id }) => id}>
          {(person) => <Row person={person()} close={close} />}
        </For>
      </div>
    </>
  );
}

// The other people at the canvas. Nothing while there are none.
export function People() {
  return (
    <Show when={others().length > 0}>
      <List />
    </Show>
  );
}
