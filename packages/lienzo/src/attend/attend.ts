import type { Params } from "../commands/command.ts";
import { API, waitsForAgent, type NoteData, type TakenData } from "../protocol.ts";
import { agentHeaders } from "../serve/agent.ts";
import { runOn } from "../serve/running.ts";
import { promptOf } from "./prompt.ts";

// How long to wait before listening again to a dev server that restarts.
const RETRY_MS = 1_000;

// How long an agent may go on once its note is resolved, for its last words.
const GRACE_MS = 10_000;

const LONGEST = 2_000;

type Options = {
  canvas: string;
  root: string;
  name: string;
  // The command that runs the agent once.
  command: string[];
  tell: (line: string) => void;
  signal: AbortSignal;
};

type Ended = { code: number; said: string };

// Hears the canvas's files and notes change. `next` settles at the first change
// after the call, so call it before reading the notes.
function listen({ canvas, name, signal }: Options) {
  let news = Promise.withResolvers<void>();
  const heard = () => {
    news.resolve();
    news = Promise.withResolvers<void>();
  };
  signal.addEventListener("abort", heard);

  async function follow() {
    const headers = agentHeaders(name);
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

const wordsOf = (text: string) => text.trim().slice(-LONGEST);

// Starts the agent on each note that waits for one, oldest first, until the
// signal. It does one at a time, so a person can undo the work of each.
export async function attend(options: Options): Promise<void> {
  const { canvas, root, name, command, tell, signal } = options;
  const news = listen(options);

  const call = (command: string, params: Params = {}) =>
    runOn(canvas, command, params, undefined, name);
  const reply = (id: number, text: string) => call("note.reply", { id: `${id}`, text });

  async function unresolved(): Promise<NoteData[] | undefined> {
    const result = await call("note.list").catch(() => undefined);

    return result?.ok ? (result.data as NoteData[]) : undefined;
  }

  // Watches a run until the agent exits. A person's reply opens the note
  // again, which stops the run that has not read it.
  async function supervise(id: number, agent: Bun.Subprocess) {
    let late: ReturnType<typeof setTimeout> | undefined;
    const stop = () => agent.kill();
    signal.addEventListener("abort", stop);

    while (agent.exitCode === null && agent.signalCode === null) {
      const next = news.next();
      const notes = await unresolved();
      const note = notes?.find((one) => one.id === id);
      if (signal.aborted || note?.state === "open") stop();
      if (notes && !note) late ??= setTimeout(stop, GRACE_MS);
      await Promise.race([agent.exited, next]);
    }

    clearTimeout(late);
    signal.removeEventListener("abort", stop);
  }

  async function run(note: TakenData): Promise<Ended> {
    const agent = Bun.spawn(command, {
      cwd: root,
      stdin: new Blob([promptOf(note)]),
      stdout: "pipe",
      stderr: "pipe",
    });
    const output = Promise.all([
      new Response(agent.stdout).text(),
      new Response(agent.stderr).text(),
    ]);
    await supervise(note.id, agent);
    const [said, failed] = await output;

    return { code: await agent.exited, said: wordsOf(said) || wordsOf(failed) };
  }

  // Leaves an answer in the thread when the agent gave none.
  async function close(id: number, { code, said }: Ended) {
    const note = (await unresolved())?.find((one) => one.id === id);
    if (!note) return tell(`note ${id}  done`);
    if (note.state === "open") return tell(`note ${id}  has a new reply`);

    if (note.thread.at(-1)?.by !== "agent") {
      const failure = `I stopped with an error (exit code ${code}).\n${said}`;
      await reply(id, code === 0 ? said || "I stopped without an answer." : failure);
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
