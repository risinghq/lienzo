import { agentCalled, installedAgents, type Launch } from "./agents.ts";
import { attend } from "./attend.ts";

// The agent that does the notes of one dev server, as the canvas controls it.
export type Agents = {
  // The names `start` takes.
  list(): Promise<string[]>;
  // Settles once the agent can start, and fails with what it lacks.
  start(name: string): Promise<void>;
  // Settles once the agent has ended.
  stop(): Promise<void>;
};

// `call` starts an agent the terminal named, by any command. `start` takes only
// a name, since a page asks for it: one installed here, or one `call` was given.
export type Runner = Agents & { call(launch: Launch): Promise<void> };

type Options = {
  root: string;
  canvas: () => Promise<string>;
  tell: (line: string) => void;
};

// Runs one agent at a time: two would race for each note.
export function runner({ root, canvas, tell }: Options): Runner {
  const called = new Map<string, Launch>();
  let current: { name: string; stop(): Promise<void> } | undefined;

  const names = () => [...new Set([...installedAgents(), ...called.keys()])];

  async function begin(name: string, launching: Promise<Launch>) {
    const stopping = new AbortController();
    const { signal } = stopping;

    const over = launching
      .then(async (launch) => {
        const address = await canvas();
        if (signal.aborted) return;
        tell(`agent   ${name} does the notes you leave on the canvas`);
        await attend({ canvas: address, root, launch, tell, signal });
      })
      // The one who started the agent hears why it could not launch.
      .catch(() => {})
      .finally(() => (current = undefined));

    current = {
      name,
      stop() {
        stopping.abort();
        return over;
      },
    };
    await launching;
  }

  function refuseSecond() {
    if (current) throw new Error(`${current.name} already does the notes; stop it first`);
  }

  return {
    list: async () => names(),

    async call(launch) {
      refuseSecond();
      called.set(launch.name, launch);
      await begin(launch.name, Promise.resolve(launch));
    },

    async start(name) {
      refuseSecond();
      if (!names().includes(name)) throw new Error(`no agent called "${name}" can start here`);
      const launch = called.get(name);
      await begin(name, launch ? Promise.resolve(launch) : agentCalled(name));
    },

    stop: async () => current?.stop(),
  };
}
