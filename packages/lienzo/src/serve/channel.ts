import type { Agents } from "../attend/runner.ts";

// How `dev` and the processes that serve the project's pages talk. A script may
// start its server through any number of other processes, which pass on the
// environment and nothing else. So `dev` opens a socket whose address the
// environment holds, and a process connects once it has something to say. A
// closed socket asks the process to stop, and closes by itself if `dev` dies.

// The agents live in the process of `dev`, so that one goes on when the server
// restarts. The process that serves the pages asks for them with one question
// and one answer each time.
type Question = { agents: keyof Agents; id: number; name?: string };
type Answer = { answers: number; data?: string[]; failed?: string };
type Told = { site: string } | Question;

async function answerFor(agents: Agents, question: Question): Promise<Answer> {
  const { id, name = "" } = question;

  try {
    if (question.agents === "list") return { answers: id, data: await agents.list() };

    await (question.agents === "start" ? agents.start(name) : agents.stop());
    return { answers: id };
  } catch (error) {
    return { answers: id, failed: error instanceof Error ? error.message : String(error) };
  }
}

export type Hub = {
  address: string;
  // Asks each connected process to stop.
  close(): void;
};

// The side of `dev`. Any page a browser holds can open a socket on this
// machine, so the address carries a secret.
export function openHub(agents: Agents, listening: (site: string) => void): Hub {
  const secret = `/${crypto.randomUUID()}`;
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request, self) {
      if (new URL(request.url).pathname === secret && self.upgrade(request)) return undefined;

      return new Response(null, { status: 404 });
    },
    websocket: {
      // A server busy with a large project may answer no ping for minutes.
      idleTimeout: 0,

      async message(socket, text) {
        const told = JSON.parse(String(text)) as Told;
        if ("site" in told) return listening(told.site);

        socket.send(JSON.stringify(await answerFor(agents, told)));
      },
    },
  });

  return {
    address: `ws://127.0.0.1:${server.port}${secret}`,
    close: () => void server.stop(true),
  };
}

export type Dev = {
  tellSite(site: string): Promise<void>;
  agents: Agents;
};

// The side of a process that serves pages. `stop` runs when `dev` asks for it.
export function connectionTo(address: string, stop: () => void): Dev {
  const waiting = new Map<number, PromiseWithResolvers<string[]>>();
  let connected: Promise<WebSocket> | undefined;
  let last = 0;

  function hear({ data }: MessageEvent) {
    const answer = JSON.parse(String(data)) as Answer;
    const asked = waiting.get(answer.answers);
    waiting.delete(answer.answers);

    if (answer.failed === undefined) asked?.resolve(answer.data ?? []);
    else asked?.reject(new Error(answer.failed));
  }

  const connect = () =>
    new Promise<WebSocket>((resolve) => {
      const socket = new WebSocket(address);
      socket.addEventListener("open", () => resolve(socket));
      socket.addEventListener("message", hear);
      socket.addEventListener("close", stop);
    });

  async function tell(told: Told) {
    connected ??= connect();
    (await connected).send(JSON.stringify(told));
  }

  async function ask(agents: keyof Agents, name?: string): Promise<string[]> {
    const id = ++last;
    const answered = Promise.withResolvers<string[]>();

    waiting.set(id, answered);
    await tell({ agents, id, name });

    return answered.promise;
  }

  return {
    tellSite: (site) => tell({ site }),
    agents: {
      list: () => ask("list"),
      start: async (name) => void (await ask("start", name)),
      stop: async () => void (await ask("stop")),
    },
  };
}
