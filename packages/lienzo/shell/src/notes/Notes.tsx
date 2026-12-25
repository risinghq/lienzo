import { createEffect, For, Show } from "solid-js";
import { API, waitsForAgent, type NoteData, type NoteElement } from "../../../src/protocol.ts";
import { Button } from "../parts/Button.tsx";
import { Hint } from "../parts/Hint.tsx";
import { TextField } from "../parts/TextField.tsx";
import { doingOn, listening } from "../state/agents.ts";
import {
  flipChanges,
  notes,
  reply,
  resolve,
  selectNote,
  setShowsDone,
  shownNote,
  showsDone,
  stop,
  unresolved,
} from "../state/notes.ts";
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

function placeOf({ at, lost }: NoteElement, { place }: NoteData): string {
  const where = place ? `${place} ${at}` : at;

  return lost ? `${where} (gone)` : where;
}

const countOf = ({ length }: string[]) => `${length} ${length === 1 ? "file" : "files"}`;

function Picture(props: { name: string; file: string }) {
  const url = () => `${API}picture/${props.file}`;

  return (
    <figure>
      <figcaption class="text-muted">{props.name}</figcaption>
      <a href={url()} target="_blank" title="Open at full size">
        <img class="mt-1 block max-w-full border border-line" src={url()} alt={props.name} />
      </a>
    </figure>
  );
}

function Note(props: { note: NoteData }) {
  const draft = createDraft(async (text, attached) => reply(props.note.id, text, await attached));
  let row!: HTMLElement;

  createEffect(() => {
    if (shownNote() === props.note.id) row.scrollIntoView({ block: "nearest" });
  });

  return (
    <section
      ref={row}
      class="border-b border-line px-3 py-3"
      classList={{ "bg-raised": shownNote() === props.note.id }}
      data-note={props.note.id}
      data-note-state={props.note.state}
    >
      <button
        type="button"
        class="block w-full text-left"
        title="Select its elements"
        onClick={() => selectNote(props.note)}
      >
        <span class="font-semibold">{props.note.id}</span>{" "}
        <span class="text-muted">
          {stateOf(props.note)}
          <Show when={props.note.versions}>
            {(count) => `, ${count()} ${count() === 1 ? "version" : "versions"}`}
          </Show>
          <Show when={props.note.area}>
            {(area) => `, an area of ${area().width} × ${area().height} px`}
          </Show>
        </span>
        <For each={props.note.area ? props.note.elements.slice(0, 1) : props.note.elements}>
          {(element) => (
            <span class="mt-1 block font-mono break-all text-muted" style={{ "font-size": "11px" }}>
              {placeOf(element, props.note)}
            </span>
          )}
        </For>
      </button>

      <For each={props.note.thread}>
        {(message) => (
          <>
            <p class="mt-2 break-words whitespace-pre-wrap select-text">
              <Show when={message.by === "agent"}>
                <span class="text-accent">Agent: </span>
              </Show>
              <Show when={message.by === "human" && message.guest}>
                <span class="text-muted">Guest: </span>
              </Show>
              {message.text}
            </p>
            <Attached names={[...(message.images ?? []), ...(message.files ?? [])]} />
          </>
        )}
      </For>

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
            <Button type="submit" disabled={draft.text().trim() === ""}>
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
      <Show
        when={ids().length > 0}
        fallback={
          <Hint>
            No open notes. Select an element, or press "Draw an area", and write what should change.{" "}
            {listening().length > 0
              ? `It goes to ${listeners()}.`
              : "Then tell your agent to do the notes."}
          </Hint>
        }
      >
        <For each={ids()}>{(id) => <Note note={notes().find((note) => note.id === id)!} />}</For>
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
