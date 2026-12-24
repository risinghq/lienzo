import type { Params } from "../commands/command.ts";
import { API, waitsForAgent, type NoteData, type TakenData } from "../protocol.ts";
import { agentHeaders } from "../serve/agent.ts";
import { attachedTo } from "../serve/images.ts";
import { imageOn, runOn } from "../serve/running.ts";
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

// Starts the agent on each note that waits for one, oldest first, until the
// signal. It does one at a time, so a person can undo the work of each.
export async function attend(options: Options): Promise<void> {
  const { canvas, root, launch, tell, signal } = options;
  const { name } = launch;
  const news = listen(options);

  const call = (command: string, params: Params = {}) =>
    runOn(canvas, command, params, undefined, name);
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
      prompt: promptOf(note),
      picture: draw(options, note.id, "before"),
      attached: attachedTo(note.thread, (image) => imageOn(canvas, image)),
      heard: (call) => report(doingOf(call)),
    });
    await supervise(note.id, agent);
    report("");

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

  let recovered = false;
  while (!signal.aborted) {
    const next = news.next();
    const notes = await unresolved();
    if (notes && !recovered) {
      await recover(notes);
      recovered = true;
    }

    const note = notes?.find(waitsForAgent);
    if (!note || !(await take(note))) await next;
  }
}
