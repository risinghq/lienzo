import { createTwoFilesPatch } from "diff";
import type { Change, Project, Session } from "../project/project.ts";
import type { FileChanges, Result, SinceChanges, StepChanges, StepData } from "../protocol.ts";
import { need, type Command, type Params } from "./command.ts";

const MOST = 200;

// A name is one line of a list.
const LONGEST_NAME = 80;

// Two texts with little in common take jsdiff minutes.
const LONGEST_MS = 1_000;

function sessionOf(project: Project): Session {
  if (!project.session) throw new Error("no dev server serves the project; run lienzo dev");

  return project.session;
}

function wholeNumber(text: string, name: string): number {
  if (!/^\d+$/.test(text)) throw new Error(`${name} "${text}" is not a whole number`);

  return Number(text);
}

function stepsOf(project: Project): StepData[] {
  const views = project.pictured?.();

  return sessionOf(project)
    .steps()
    .map((step) => {
      const picture = views?.get(step.id);

      return picture ? { ...step, picture } : step;
    });
}

function stepIn(project: Project, params: Params): StepData {
  const id = wholeNumber(need(params, "step"), "step");
  const step = stepsOf(project).find((one) => one.id === id);
  if (!step) throw new Error(`the history holds no step ${id}`);

  return step;
}

function diffOf({ file, before, after, bytes }: Change): string | null {
  if (bytes) return null;

  const names = [
    before === undefined ? "/dev/null" : file,
    after === undefined ? "/dev/null" : file,
  ];
  const patch = createTwoFilesPatch(names[0]!, names[1]!, before ?? "", after ?? "", "", "", {
    context: 3,
    timeout: LONGEST_MS,
  });

  return patch ?? null;
}

const diffsOf = (changes: Change[]): FileChanges =>
  changes.map((change) => ({ file: change.file, diff: diffOf(change) }));

export const historyList: Command = {
  name: "history.list",
  does: "Lists the steps that changed files, by commands or by the agents on notes, newest first. They are kept when the dev server stops.",
  params: {},
  optional: { limit: `how many steps, ${MOST} by default` },
  reads: true,

  async run(project, { limit = String(MOST) }): Promise<Result> {
    const most = wholeNumber(limit, "limit");
    const data: StepData[] = stepsOf(project).toReversed().slice(0, most);

    return { ok: true, changed: [], data };
  },
};

export const historyShow: Command = {
  name: "history.show",
  does: "Shows one step of history.list, with its diff of each file.",
  params: { step: "the step's id, as history.list gives it" },
  reads: true,

  async run(project, params): Promise<Result> {
    const step = stepIn(project, params);
    const changes = diffsOf(sessionOf(project).textsOf(step.id) ?? []);

    return { ok: true, changed: [], data: { ...step, changes } satisfies StepChanges };
  },
};

export const historyCompare: Command = {
  name: "history.compare",
  does: "Shows what changed between a step and now, as a diff of each file that later steps changed. Edits made to those files outside lienzo count too.",
  params: { step: "the step's id, as history.list gives it, or 0 for the start" },
  reads: true,

  async run(project, params): Promise<Result> {
    const id = wholeNumber(need(params, "step"), "step");
    const since = await sessionOf(project).since(id);
    if (!since) throw new Error(`the history holds no step ${id}`);

    return { ok: true, changed: [], data: { changes: diffsOf(since) } satisfies SinceChanges };
  },
};

export const historyName: Command = {
  name: "history.name",
  does: "Names the point after a step, so that a person finds it again. An empty name takes it out.",
  params: {
    step: "the step's id, as history.list gives it",
    name: `up to ${LONGEST_NAME} characters, as "Before the new header"`,
  },

  async run(project, params): Promise<Result> {
    const name = (params.name ?? "").trim().replace(/\s+/g, " ");
    if (name.length > LONGEST_NAME) {
      throw new Error(`the name is longer than ${LONGEST_NAME} characters`);
    }

    return sessionOf(project).name(wholeNumber(need(params, "step"), "step"), name);
  },
};

export const historyReturn: Command = {
  name: "history.return",
  does: "Puts the files back as they were right after a step, or before the first step with 0. Only files that later steps changed are written, with any other edits made to them since. It is a new step, so undo takes it back.",
  params: { step: "the step's id, as history.list gives it, or 0" },

  async run(project, params): Promise<Result> {
    return sessionOf(project).returnTo(wholeNumber(need(params, "step"), "step"), project);
  },
};
