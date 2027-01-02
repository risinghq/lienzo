import { MotionList } from "@risinghq/ui/solid/feedback";
import { createEffect, createMemo, For, Show } from "solid-js";
import {
  waitsForAgent,
  type NoteData,
  type NoteElement,
  type NoteMessage,
} from "../../../src/protocol.ts";
import { Button } from "../parts/Button.tsx";
import { countOf } from "../parts/count.ts";
import { Hint } from "../parts/Hint.tsx";
import { Place } from "../parts/Place.tsx";
import { TextField } from "../parts/TextField.tsx";
import { urlOf } from "../server.ts";
import { doingOn } from "../state/features/agents.ts";
import {
  flipChanges,
  listening,
  notes,
  reply,
  resolve,
  selectNote,
  setShowsDone,
  shownNote,
  showsDone,
  stop,
  unresolved,
} from "../state/features/notes.ts";
import { login } from "../state/link/source.ts";
import { Agent } from "./Agent.tsx";
import { AddFile, Attached, DraftAttached } from "./Attached.tsx";
import { createDraft } from "./draft.ts";

const listeners = () => listening().join(" and ");

function waitOf(note: NoteData): string {
  if (listening().length === 0) return "Waits for an agent";
  if (waitsForAgent(note)) return `Next for ${listeners()}`;

  return note.thread.at(-1)?.guest ? "Waits for the developer's reply" : "Waits for a reply";
}

function stateOf(note: NoteData): string {
  if (note.state === "resolved") return "Done";
  const isAnswered = note.thread.at(-1)?.by === "agent";
  if (note.state === "open") return isAnswered ? "Waits for your reply" : waitOf(note);

  const agent = note.agent ?? "An agent";
  if (isAnswered) return `${agent} replied`;

  const doing = doingOn(note.id);
  return doing ? `${agent}: ${doing}` : `${agent} has it`;
}

function Where(props: { element: NoteElement; note: NoteData }) {
  return (
    <span class="block font-mono text-small break-all text-muted">
      <Show when={props.note.place}>{(place) => `${place()} `}</Show>
      <Place at={props.element.at} />
      <Show when={props.element.lost}> (gone)</Show>
    </span>
  );
}

function Picture(props: { name: string; file: string }) {
  const url = () => urlOf(`picture/${props.file}`);

  return (
    <figure>
      <figcaption class="text-muted">{props.name}</figcaption>
      <a href={url()} target="_blank" title="Open at full size">
        <img
          class="mt-1 block max-w-full rounded-md border border-line"
          src={url()}
          alt={props.name}
        />
      </a>
    </figure>
  );
}

// Who wrote a message, when it is another person.
function writerOf({ by, from, guest }: NoteMessage): string | undefined {
  if (by === "agent" || (from !== undefined && from === login)) return undefined;
  if (from !== undefined) return `@${from}`;

  return guest ? "Guest" : undefined;
}

// What an agent says is set in from the edge, so a thread reads as two sides.
function Message(props: { message: NoteMessage }) {
  const isAgent = () => props.message.by === "agent";

  return (
    <div class={["mt-2.5", { "border-l-2 border-agent pl-2.5": isAgent() }]}>
      <Show when={isAgent()}>
        <p class="text-small font-medium text-agent-ink">Agent</p>
      </Show>
      <Show when={writerOf(props.message)}>
        {(writer) => <p class="text-small font-medium text-muted">{writer()}</p>}
      </Show>

      <p class="break-words whitespace-pre-wrap select-text">{props.message.text}</p>
      <Attached names={[...(props.message.images ?? []), ...(props.message.files ?? [])]} />
    </div>
  );
}

function Note(props: { note: NoteData }) {
  const draft = createDraft(async (text, attached) => reply(props.note.id, text, await attached));
  let row!: HTMLElement;

  const isShown = createMemo(() => shownNote() === props.note.id);
  createEffect(isShown, (isNow) => {
    if (isNow) row.scrollIntoView({ block: "nearest" });
  });

  return (
    <section
      ref={row}
      class={["border-b border-line px-3 py-3", { "bg-raised": isShown() }]}
      data-note={props.note.id}
      data-note-state={props.note.state}
    >
      <button
        type="button"
        class="flex w-full gap-2 text-left"
        title="Select its elements"
        onClick={() => selectNote(props.note)}
      >
        <span
          class={[
            "grid h-[18px] min-w-[18px] shrink-0 place-items-center self-start rounded-full bg-accent px-1 text-tag font-semibold text-on-accent",
            { "opacity-50": props.note.state === "resolved" },
          ]}
        >
          {props.note.id}
        </span>

        <span class="min-w-0 flex-1">
          <span class="block font-medium">
            {stateOf(props.note)}
            <Show when={props.note.versions}>
              {(count) => `, ${count()} ${count() === 1 ? "version" : "versions"}`}
            </Show>
            <Show when={props.note.area}>
              {(area) => `, an area of ${area().width} × ${area().height} px`}
            </Show>
          </span>
          <For each={props.note.area ? props.note.elements.slice(0, 1) : props.note.elements}>
            {(element) => <Where element={element} note={props.note} />}
          </For>
        </span>
      </button>

      <For each={props.note.thread}>{(message) => <Message message={message} />}</For>

      <Show when={props.note.pictures} keyed>
        {(pictures) => (
          <div class="mt-2 flex flex-col gap-2" data-note-pictures>
            <Picture name="Before" file={pictures.before} />
            <Picture name="After" file={pictures.after} />
          </div>
        )}
      </Show>

      <Show when={props.note.changed}>
        {(changed) => (
          <div class="mt-2 flex items-center justify-between gap-2" data-note-changed>
            <span class="text-muted" title={changed().files.join("\n")}>
              {changed().undone ? "Undone in" : "Changed"} {countOf(changed().files)}
            </span>
            <Button onClick={() => void flipChanges(props.note)}>
              {changed().undone ? "Redo changes" : "Undo changes"}
            </Button>
          </div>
        )}
      </Show>

      <form class="mt-2" {...draft.form}>
        <div class="flex gap-2">
          <TextField
            {...draft.field}
            name="reply"
            aria-label={`Reply to note ${props.note.id}`}
            placeholder={props.note.state === "resolved" ? "Reply to reopen" : "Reply"}
            title="Enter sends the reply. Paste or drop an image or a file to add it."
            class="min-w-0"
            value={draft.text()}
            onInput={(event) => draft.setText(event.currentTarget.value)}
          />
          <Show when={props.note.state !== "resolved"}>
            <Show
              when={doingOn(props.note.id)}
              fallback={<Button onClick={() => void resolve(props.note.id)}>Done</Button>}
            >
              <Button onClick={() => void stop(props.note.id)}>Stop</Button>
            </Show>
          </Show>
        </div>
        <DraftAttached draft={draft} />
        <Show when={!draft.isEmpty()}>
          <div class="mt-2 flex gap-2">
            <Button main type="submit" busy={draft.isSending() && "Sending"}>
              Reply
            </Button>
            <AddFile draft={draft} />
          </div>
        </Show>
      </form>
    </section>
  );
}

export function Notes() {
  const ids = () => (showsDone() ? notes() : unresolved()).map(({ id }) => id);
  const resolved = () => notes().length - unresolved().length;

  return (
    <div data-notes>
      <Agent />

      <Show
        when={ids().length > 0}
        fallback={
          <Hint>
            No open notes. Select an element, or press "Draw an area", and write what should change.{" "}
            {listening().length === 0 &&
              "An agent you already have open can do them too: tell it to do the notes."}
          </Hint>
        }
      >
        <MotionList as="div">
          <For each={ids()}>{(id) => <Note note={notes().find((note) => note.id === id)!} />}</For>
        </MotionList>
      </Show>

      <Show when={resolved() > 0}>
        <div class="px-3 py-3">
          <Button onClick={() => setShowsDone((on) => !on)}>
            {showsDone() ? "Hide" : "Show"} done ({resolved()})
          </Button>
        </div>
      </Show>
    </div>
  );
}
