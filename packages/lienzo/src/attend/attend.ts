import type { Params } from "../commands/command.ts";
import { API, waitsForAgent, type NoteData, type TakenData } from "../protocol.ts";
import { agentHeaders } from "../serve/agent.ts";
import { filesFor } from "../serve/files.ts";
import { attachedTo } from "../serve/images.ts";
import { fileOn, imageOn, runOn } from "../serve/running.ts";
import { parseLocation } from "../source/location.ts";
import type { Launch } from "./agents.ts";
import { doingOf } from "./doing.ts";
import { promptOf } from "./prompt.ts";
import { runAgent, type Run } from "./session.ts";

// How long to wait before listening again to a dev server that restarts.
const RETRY_MS = 1_000;

// How long an agent may go on once its note is resolved, for its last words.
const GRACE_MS = 10_000;

const LONGEST = 2_000;

type Options = {
  canvas: string;
  root: string;
  launch: Launch;
  tell: (line: string) => void;
  signal: AbortSignal;
};

type Ended = { said: string } | { failed: string };

// Hears the canvas's files and notes change. `next` settles at the first change
// after the call, so call it before reading the notes.
function listen({ canvas, launch, signal }: Options) {
  let news = Promise.withResolvers<void>();
  const heard = () => {
    news.resolve();
    news = Promise.withResolvers<void>();
  };
  signal.addEventListener("abort", heard);

  async function follow() {
    const headers = agentHeaders(launch.name);
    const { body } = await fetch(new URL(`${API}events`, canvas), { headers, signal });
    for await (const _ of body ?? []) heard();
  }

  void (async () => {
    while (!signal.aborted) {
      // A dev server that restarts drops the stream, or refuses the next one.
      await follow().catch(() => {});
      await Bun.sleep(RETRY_MS);
    }
  })();

  return { next: () => news.promise };
}

// Tells the canvas what the agent does on a note, in the order it does it.
function reporter({ canvas, launch }: Options, note: number) {
  const headers = agentHeaders(launch.name);
  let last = "";
  let sent: Promise<unknown> = Promise.resolve();

  return function report(doing: string | undefined) {
    if (doing === undefined || doing === last) return;
    last = doing;
    const body = JSON.stringify({ note, doing });
    const send = () => fetch(new URL(`${API}working`, canvas), { method: "POST", headers, body });
    sent = sent.then(send).catch(() => {});
    return sent;
  };
}

// Has the canvas draw how a note's elements look now, and returns the picture's
// file. Work on the note goes on without one.
async function draw({ canvas, launch, signal }: Options, note: number, when: "before" | "after") {
  const reply = await fetch(new URL(`${API}draw`, canvas), {
    method: "POST",
    headers: agentHeaders(launch.name),
    body: JSON.stringify({ note, when }),
    signal,
  }).catch(() => undefined);
  if (!reply?.ok) return undefined;

  return ((await reply.json()) as { file: string | null }).file ?? undefined;
}

// The picture that goes with the prompt. A note that asks for versions keeps no
// pictures, so its page is drawn for the agent alone.
async function pictureFor(options: Options, { id, versions }: NoteData) {
  if (!versions) return draw(options, id, "before");

  const { canvas, launch } = options;
  const drawn = await runOn(
    canvas,
    "note.screenshot",
    { id: `${id}` },
    { agent: launch.name },
  ).catch(() => undefined);

  return drawn?.ok ? (drawn.data as { files: string[] }).files[0] : undefined;
}

// Has the canvas hold files for the note, once no other note's agent does.
async function hold({ canvas, launch, signal }: Options, note: number, files: string[]) {
  const reply = await fetch(new URL(`${API}hold`, canvas), {
    method: "POST",
    headers: agentHeaders(launch.name, `${note}`),
    body: JSON.stringify(files),
    signal,
  }).catch(() => undefined);

  return reply?.ok === true && ((await reply.json()) as { held: boolean }).held;
}

const filesOf = ({ elements }: NoteData) => elements.map(({ at }) => parseLocation(at).file);

// The oldest of the unresolved notes that waits for an agent and is on none of
// the files of those under way, whose agents would keep this one waiting. An
// agent that resolved its note has only its last words left, and keeps nobody.
function nextOf(notes: NoteData[], underWay: Set<number>): NoteData | undefined {
  const busy = new Set(notes.filter(({ id }) => underWay.has(id)).flatMap(filesOf));

  return notes.find(
    (note) =>
      waitsForAgent(note) &&
      !underWay.has(note.id) &&
      !filesOf(note).some((file) => busy.has(file)),
  );
}

// Starts the agent on each note that waits for one, oldest first, until the
// signal. Notes on different files go two at a time, when the agent asks before
// it writes. Any other agent does one at a time, so that a person can undo the
// work of each.
export async function attend(options: Options): Promise<void> {
  const { canvas, root, launch, tell, signal } = options;
  const { name } = launch;
  const news = listen(options);

  const call = (command: string, params: Params = {}) =>
    runOn(canvas, command, params, { agent: name });
  const reply = (id: number, text: string) => call("note.reply", { id: `${id}`, text });

  async function unresolved(): Promise<NoteData[] | undefined> {
    const result = await call("note.list").catch(() => undefined);

    return result?.ok ? (result.data as NoteData[]) : undefined;
  }

  // Watches a run until it ends. A person's reply opens the note again, which
  // stops the run that has not read it, and so does note.stop.
  async function supervise(id: number, { said, stop }: Run) {
    let late: ReturnType<typeof setTimeout> | undefined;
    signal.addEventListener("abort", stop);

    let over = false;
    const ended = said.then(
      () => (over = true),
      () => (over = true),
    );
    while (!over) {
      const next = news.next();
      const notes = await unresolved();
      const note = notes?.find((one) => one.id === id);
      if (signal.aborted || note?.state === "open") stop();
      if (notes && !note) late ??= setTimeout(stop, GRACE_MS);
      await Promise.race([ended, next]);
    }

    clearTimeout(late);
    signal.removeEventListener("abort", stop);
  }

  async function run(note: TakenData): Promise<Ended> {
    const report = reporter(options, note.id);
    report("Starting");
    const agent = runAgent({
      launch,
      root,
      canvas,
      note: note.id,
      prompt: promptOf(note),
      picture: pictureFor(options, note),
      images: attachedTo(note.thread, (image) => imageOn(canvas, image)),
      files: filesFor(note.thread, (file) => fileOn(canvas, file)),
      heard: (call) => report(doingOf(call)),
      hold: (files) => hold(options, note.id, files),
    });
    await supervise(note.id, agent);
    // The canvas counts the work here, so it hears of the end before anything
    // else happens to the note.
    await report("");

    return agent.said.then(
      (said) => ({ said: said.slice(-LONGEST) }),
      (error: unknown) => ({
        failed: (error instanceof Error ? error.message : String(error)).slice(-LONGEST),
      }),
    );
  }

  // Leaves an answer in the thread when the agent gave none.
  async function close(id: number, ended: Ended) {
    const note = (await unresolved())?.find((one) => one.id === id);
    if (!note) {
      await draw(options, id, "after");
      return tell(`note ${id}  done`);
    }
    if (note.state === "open") {
      return tell(`note ${id}  ${waitsForAgent(note) ? "has a new reply" : "stopped"}`);
    }

    if (note.thread.at(-1)?.by !== "agent") {
      const words = "failed" in ended ? `I stopped with an error: ${ended.failed}` : ended.said;
      await reply(id, words || "I stopped without an answer.");
    }
    tell(`note ${id}  waits for your reply`);
  }

  async function take({ id, thread }: NoteData): Promise<boolean> {
    const taken = await call("note.take", { id: `${id}` }).catch(() => undefined);
    if (!taken?.ok) return false;

    tell(`note ${id}  ${name} starts: ${thread.at(-1)!.text.split("\n")[0]}`);
    const ended = await run(taken.data as TakenData);
    if (!signal.aborted) await close(id, ended);

    return true;
  }

  // A run that ended with its dev server left its note taken.
  async function recover(notes: NoteData[]) {
    for (const { id, state, agent, thread } of notes) {
      if (state !== "taken" || agent !== name || thread.at(-1)?.by === "agent") continue;
      await reply(id, "I was stopped. Reply to start me again.");
    }
  }

  const together = launch.asksToWrite ? 2 : 1;
  const underWay = new Set<number>();
  const works = new Set<Promise<void>>();

  // A note that could not be taken waits for `news`, or it would be tried again
  // at once.
  function begin(note: NoteData, news: Promise<void>) {
    underWay.add(note.id);
    const work = take(note)
      .then((taken) => (taken ? undefined : news))
      .catch((error: unknown) => tell(`note ${note.id}  ${String(error)}`))
      .finally(() => {
        underWay.delete(note.id);
        works.delete(work);
      });
    works.add(work);
  }

  let recovered = false;
  while (!signal.aborted) {
    const next = news.next();
    const notes = await unresolved();
    if (notes && !recovered) {
      await recover(notes);
      recovered = true;
    }

    while (notes && works.size < together) {
      const note = nextOf(notes, underWay);
      if (!note) break;
      begin(note, next);
    }
    await Promise.race([next, ...works]);
  }
  await Promise.all(works);
}
