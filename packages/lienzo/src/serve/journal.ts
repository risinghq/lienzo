import type { Problem, Seen, TraceEntry } from "../protocol.ts";

const MOST_PROBLEMS = 50;
const MOST_TRACED = 500;
const LONGEST = 4_000;

// How long a change waits for the next, so a page that fails in a loop does not
// flood the canvases.
const QUIET_MS = 300;

// A read faster than this says nothing about what is slow.
const SLOW_MS = 1_000;

const FROM: ReadonlySet<unknown> = new Set([
  "server",
  "page",
  "canvas",
] satisfies Problem["from"][]);

// `frames` are the frames whose open page shows it.
type Kept = Problem & { frames: Set<string> };

// Takes the project's own words out of a text: what is quoted, and any path or
// address.
const withoutNames = (text: string) =>
  text.replace(/(["'`“]).*?["'`”]/gs, "…").replace(/\S*[/\\]\S*/g, "…");

// The places in a stack, without the message above them, which can quote the
// project.
const placesOf = (stack: string) =>
  stack
    .split("\n")
    .filter((line) => /^\s*at |@.*:\d+:\d+$/.test(line))
    .join("\n");

// What went wrong in the project's server, its pages and the canvas, for the
// person and their agent; and a trace of how lienzo itself did, for the people
// who make it. The trace holds no text of the project, but for what a person
// chose to send.
export function journal(changed: (problems: Problem[]) => void) {
  const problems = new Map<string, Kept>();
  const traced: TraceEntry[] = [];
  let lastProblem = 0;
  let lastTraced = 0;
  let telling: ReturnType<typeof setTimeout> | undefined;

  const list = (): Problem[] =>
    [...problems.values()]
      .map(({ frames: _, ...problem }) => problem)
      .sort((one, other) => other.last - one.last);

  function tellSoon() {
    telling ??= setTimeout(() => {
      telling = undefined;
      changed(list());
    }, QUIET_MS);
  }

  function trace(entry: Omit<TraceEntry, "n" | "at">) {
    traced.push({ n: ++lastTraced, at: Date.now(), ...entry });
    if (traced.length > MOST_TRACED) traced.shift();
  }

  function addProblem({
    from,
    text,
    where,
    frame,
  }: Extract<Seen, { problem: unknown }>["problem"]) {
    const clipped = text.slice(0, LONGEST);
    const key = JSON.stringify([from, where, clipped]);
    const known = problems.get(key);

    if (known) {
      known.count++;
      known.last = Date.now();
      if (frame !== undefined) known.frames.add(frame);
      return tellSoon();
    }

    problems.set(key, {
      id: ++lastProblem,
      from,
      text: clipped,
      where,
      count: 1,
      last: Date.now(),
      frames: new Set(frame === undefined ? [] : [frame]),
    });
    if (problems.size > MOST_PROBLEMS) problems.delete(problems.keys().next().value!);

    trace({ kind: "problem", name: from, text: from === "canvas" ? placesOf(text) : undefined });
    tellSoon();
  }

  // The frame loaded its page again, so what the page before it said is over.
  function startAfresh(frame: string) {
    for (const [key, { from, frames }] of problems) {
      if (!frames.delete(frame) || from !== "page" || frames.size > 0) continue;

      problems.delete(key);
      tellSoon();
    }
  }

  return {
    list,

    see(seen: Seen) {
      if ("problem" in seen) addProblem(seen.problem);
      else if ("fresh" in seen) startAfresh(seen.fresh);
      else trace({ kind: "shown", name: "edit", ms: Math.round(seen.shown) });
    },

    clear() {
      problems.clear();
      tellSoon();
    },

    ran(name: string, ms: number, { reads, refused }: { reads: boolean; refused?: string }) {
      if (reads && ms < SLOW_MS) return;

      trace({
        kind: reads ? "read" : "command",
        name,
        ms: Math.round(ms),
        text: refused && withoutNames(refused),
      });
    },

    report(words: string) {
      const seen = list().map(({ from, where = "", count, text }) =>
        [`[${from}] ${where} ×${count}`, text].join("\n"),
      );
      trace({ kind: "report", name: "person", text: [words, ...seen].join("\n\n") });
    },

    // What it traced after the entry numbered `after`.
    since: (after: number) => traced.filter(({ n }) => n > after),
  };
}

// Whether a canvas, or the process that started the server, may have sent it.
export function isSeen(value: unknown): value is Seen {
  if (typeof value !== "object" || value === null) return false;

  const { problem, fresh, shown } = value as Record<string, unknown>;
  if (problem === undefined) return typeof fresh === "string" || Number.isFinite(shown);

  const { from, text, where, frame } = (problem ?? {}) as Record<string, unknown>;
  const isText = (one: unknown) => one === undefined || typeof one === "string";

  return FROM.has(from) && typeof text === "string" && isText(where) && isText(frame);
}
