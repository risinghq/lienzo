import { createMemo, For, Show, untrack } from "solid-js";
import type { Ref } from "../../../src/bridge/protocol.ts";
import type { Person } from "../../../src/protocol.ts";
import { place, type Rect } from "../lib/spacing.ts";
import { boxesOf } from "../state/frames/boxes.ts";
import type { Frame } from "../state/frames/frame-layout.ts";
import { colorOf, frameFor, isSameRef, nameOf, others } from "../state/features/people.ts";
import { view } from "../state/frames/view.ts";
import styles from "./People.module.css";

const markOf = (frame: string, ref: Ref) =>
  boxesOf(frame)?.marks.find((mark) => isSameRef(mark.ref, ref))?.box;

const scrollOf = (frame: string) => boxesOf(frame)?.scroll ?? { x: 0, y: 0 };

// The part of the layer that lies over a page, in the page's own px. A pan or a
// zoom moves it whole, so a pointer in it glides only when its person moves it.
const over = ({ x, y, width, height }: Frame) => ({
  transform: `translate(${view().x + x * view().zoom}px, ${view().y + y * view().zoom}px) scale(${view().zoom})`,
  width: `${width}px`,
  height: `${height}px`,
  "--zoom": view().zoom,
});

type Shown = { person: Person; frame: Frame };

const pointers = (): Shown[] =>
  others().flatMap((person) => {
    const frame = person.pointer && frameFor(person.pointer);
    return frame ? [{ person, frame }] : [];
  });

const selections = (): Shown[] =>
  others().flatMap((person) => {
    const frame = person.selected && frameFor(person.selected);
    return frame ? [{ person, frame }] : [];
  });

function Pointer(props: Shown) {
  const box = () => {
    const { pointer } = props.person;
    return pointer ? markOf(props.frame.id, pointer.ref) : undefined;
  };

  // In the document and not in the window, so a scroll does not make it glide.
  // The page tells the box of a new element a moment after the person is on it.
  const spot = createMemo((last: { x: number; y: number } | undefined) => {
    const [now, pointer] = [box(), props.person.pointer];
    if (!now || !pointer) return last;

    const scroll = untrack(() => scrollOf(props.frame.id));
    return {
      x: now.x + scroll.x + pointer.x * now.width,
      y: now.y + scroll.y + pointer.y * now.height,
    };
  });

  const isInView = () => {
    const at = spot();
    if (!at) return false;

    const scroll = scrollOf(props.frame.id);
    const [x, y] = [at.x - scroll.x, at.y - scroll.y];
    return x >= 0 && y >= 0 && x <= props.frame.width && y <= props.frame.height;
  };

  return (
    <Show when={spot()}>
      {(at) => (
        <div class={styles.page} style={over(props.frame)}>
          <div
            style={{
              transform: `translate(${-scrollOf(props.frame.id).x}px, ${-scrollOf(props.frame.id).y}px)`,
            }}
          >
            <div
              class={styles.pointer}
              style={{
                transform: `translate(${at().x}px, ${at().y}px)`,
                "--person": colorOf(props.person),
              }}
              data-person-pointer={props.person.id}
              data-lost={box() ? undefined : ""}
              data-outside={isInView() ? undefined : ""}
            >
              <div class={styles.glyph}>
                <svg width="16" height="18" viewBox="0 0 16 18" aria-hidden="true">
                  <path d="M1 1 L14 8.5 L7.8 10.2 L4.6 16 Z" />
                </svg>
                <span class={styles.name}>{nameOf(props.person)}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </Show>
  );
}

// The name under a selected element, for a person whose pointer is elsewhere.
function Owner(props: Shown & { at: Rect }) {
  const bottom = () => props.at.y + props.at.height;
  const isInView = () =>
    bottom() > 0 &&
    bottom() <= props.frame.height &&
    props.at.x >= 0 &&
    props.at.x < props.frame.width;

  return (
    <Show when={!props.person.pointer && isInView()}>
      <div class={styles.page} style={over(props.frame)}>
        <span
          class={styles.owner}
          style={{
            left: `${props.at.x}px`,
            top: `${bottom()}px`,
            "--person": colorOf(props.person),
          }}
        >
          {nameOf(props.person)}
        </span>
      </div>
    </Show>
  );
}

function Selection(props: Shown) {
  const box = () => {
    const { selected } = props.person;
    return selected ? markOf(props.frame.id, selected.ref) : undefined;
  };

  return (
    <Show when={box()}>
      {(at) => (
        <>
          <div class={`${styles.page} ${styles.clipped}`} style={over(props.frame)}>
            <div
              class={styles.selection}
              style={{ ...place(at()), "--person": colorOf(props.person) }}
              data-person-selection={props.person.id}
            />
          </div>
          <Owner {...props} at={at()} />
        </>
      )}
    </Show>
  );
}

// Another frame is another element, so a pointer never glides from page to page.
const keyOf = ({ person, frame }: Shown) => `${person.id} ${frame.id}`;

// Where the other people at the canvas are.
export function People() {
  return (
    <div class={styles.layer} aria-hidden="true">
      <For each={selections()} keyed={keyOf}>
        {(shown) => <Selection {...shown()} />}
      </For>

      <For each={pointers()} keyed={keyOf}>
        {(shown) => <Pointer {...shown()} />}
      </For>
    </div>
  );
}
