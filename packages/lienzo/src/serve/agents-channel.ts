import type { Agents } from "../attend/runner.ts";

// The agents live in the process of `dev`, so that one goes on when the server
// restarts. The process that serves the pages asks for them here, with one
// question and one answer each time.

export type AgentsQuestion = { agents: keyof Agents; id: number; name?: string };
type Answer = { answers: number; data?: string[]; failed?: string };

const isAnswer = (message: unknown): message is Answer =>
  typeof message === "object" && message !== null && "answers" in message;

// The agents as the server's process reaches them, or undefined in a process
// that `dev` cannot hear.
export function agentsOfDev(): Agents | undefined {
  if (!process.send) return undefined;

  const waiting = new Map<number, PromiseWithResolvers<string[]>>();
  let last = 0;

  process.on("message", (message: unknown) => {
    if (!isAnswer(message)) return;

    const asked = waiting.get(message.answers);
    waiting.delete(message.answers);
    if (message.failed === undefined) asked?.resolve(message.data ?? []);
    else asked?.reject(new Error(message.failed));
  });

  function ask(agents: keyof Agents, name?: string): Promise<string[]> {
    const id = ++last;
    const answered = Promise.withResolvers<string[]>();

    waiting.set(id, answered);
    process.send!({ agents, id, name } satisfies AgentsQuestion);

    return answered.promise;
  }

  return {
    list: () => ask("list"),
    start: async (name) => void (await ask("start", name)),
    stop: async () => void (await ask("stop")),
  };
}

// What `dev` answers.
export async function answerFor(agents: Agents, question: AgentsQuestion): Promise<Answer> {
  const { id, name = "" } = question;

  try {
    if (question.agents === "list") return { answers: id, data: await agents.list() };

    await (question.agents === "start" ? agents.start(name) : agents.stop());
    return { answers: id };
  } catch (error) {
    return { answers: id, failed: error instanceof Error ? error.message : String(error) };
  }
}
