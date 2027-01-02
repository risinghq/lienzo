import type { IncomingMessage } from "node:http";
import type { Agents } from "../attend/runner.ts";
import { editOf } from "../client/agent.ts";
import { isBeside, isRead, run, titleOf } from "../commands/registry.ts";
import { history } from "../project/history.ts";
import { holds } from "../project/holds.ts";
import { logFile } from "../project/log-file.ts";
import type { Change, Facts, Project } from "../project/project.ts";
import { serial } from "../project/serial.ts";
import {
  AGENT_EDITED,
  HISTORY_CHANGED,
  PICTURE_DRAWN,
  PICTURES_REFUSED,
  PROBLEMS,
  type PageView,
  type Result,
} from "../protocol.ts";
import { whoOf, type Caller } from "./caller.ts";
import { canvases } from "./canvases.ts";
import { framePictures } from "./frame-pictures.ts";
import { siteOf } from "./http.ts";
import { journal } from "./journal.ts";
import { people } from "./people.ts";
import { sources } from "./sources.ts";
import { stepPictures } from "./step-pictures.ts";

export type Asked = { name: string; params: unknown; ids?: boolean };

// `written` hears each file lienzo writes, by absolute path. `agents` are the
// ones a person can start from the canvas.
export type Options = { written?: (file: string) => void; agents?: Agents };

export type Serving = ReturnType<typeof serving>;

// All that one dev server keeps while it runs, and the one way to run a command
// on it.
export function serving(facts: Facts, { written, agents }: Options) {
  const log = logFile<PageView>(facts.root);
  const past = history(facts, log, { written, grew: () => open.tellAll(HISTORY_CHANGED) });
  const looks = stepPictures(log, {
    newest: past.newest,
    drawn: () => open.tellAll(HISTORY_CHANGED),
  });
  const held = holds();
  const pictures = framePictures(facts.root, {
    drawn: (canvas, picture) => open.tell(canvas, PICTURE_DRAWN, picture),
    refused: (canvas) => open.tell(canvas, PICTURES_REFUSED, null),
  });
  const open = canvases(held, pictures.leave);
  const kept = journal((problems) => open.tellAll(PROBLEMS, problems));
  const present = people();
  const files = sources(open.changed);
  const project: Project = {
    ...facts,
    holds: held,
    follow: files.follow,
    ask: open.ask,
    session: past.session,
    problems: kept.list,
  };

  // An edit reads a file, then writes it, and undo checks the file against
  // its record before it writes. Interleaved, two edits lose one and two
  // undos clear the history, so commands and undo/redo run one at a time.
  // `answer` stays outside: a queued command can be waiting on it.
  const queue = serial();

  // `ids` asks for elements by id: the canvas does, a person's terminal does not.
  async function runAs(
    caller: Caller,
    request: IncomingMessage,
    { name, params, ids }: Asked,
  ): Promise<Result> {
    const { agent, note } = caller;
    const by = agent === undefined ? "human" : "agent";
    const given = (params ?? {}) as Record<string, string>;
    const made: Change[] = [];
    let refused: string[] | undefined;

    function claim(wanted: string[]) {
      if (note === undefined) return;
      const holder = held.claim(note, wanted);
      if (holder === undefined) return;

      refused = wanted;
      throw new Error(
        `the agent on note ${holder} is changing ${wanted.join(", ")}; do the rest first, then call this again`,
      );
    }

    const called: Project = {
      ...project,
      site: siteOf(request),
      by,
      agent,
      ids,
      guest: caller.isGuest,
      account: caller.login,
      pictured: () => looks.viewsFor(whoOf(caller)),
      claim,
      record(changes) {
        made.push(...changes);
        past.record(changes, by, { title: titleOf(name, given), agent });
      },
    };
    const task = async () => {
      const from = performance.now();
      const result = await run(called, name, given);
      kept.ran(name, performance.now() - from, {
        reads: isRead(name) || isBeside(name),
        refused: result.ok ? undefined : result.reason,
      });
      if (agent !== undefined && made.length > 0) {
        open.tellAll(AGENT_EDITED, editOf(facts, agent, given, made));
      }

      return result;
    };

    if (isBeside(name)) return task();

    // The wait is outside the queue, which the holder needs to finish. The
    // command then runs afresh, on what the holder left.
    const result = await queue(task);
    if (note === undefined || !refused || made.length > 0) return result;

    return (await held.wait(note, refused)) ? queue(task) : result;
  }

  return { project, agents, past, looks, held, pictures, open, kept, present, queue, runAs };
}
