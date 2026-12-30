import path from "node:path";
import { installed } from "./adapter.ts";

// How to start an agent that speaks the Agent Client Protocol on its stdio.
// `meta` goes with each new session.
export type Launch = {
  name: string;
  command: string[];
  env?: Record<string, string>;
  meta?: Record<string, unknown>;
  // Its own sandbox lets it work in the project, so when it asks to touch a
  // file it asks to leave the sandbox.
  sandboxed?: boolean;
  // It asks before it writes any file, so lienzo can run two at once and keep
  // each off the files of the other.
  asksToWrite?: boolean;
};

type Adapted = (cli: string) => Promise<Omit<Launch, "name">>;

// Claude Code without its shell and web tools, and without the user's own
// settings, which could allow more.
const CLAUDE_META = {
  claudeCode: {
    options: {
      settingSources: [],
      strictMcpConfig: true,
      allowDangerouslySkipPermissions: false,
      tools: ["Read", "Edit", "Write", "Glob", "Grep"],
      extraArgs: { restricted: null },
    },
  },
};

const claude: Adapted = async (cli) => ({
  command: await installed("@agentclientprotocol/claude-agent-acp", "0.119.2"),
  env: { CLAUDE_CODE_EXECUTABLE: cli },
  meta: CLAUDE_META,
  asksToWrite: true,
});

// Codex's sandbox writes only in the project and has no network. In this mode
// it asks to leave the sandbox, where its default approves some of that itself.
const codex: Adapted = async (cli) => ({
  command: await installed("@agentclientprotocol/codex-acp", "2.17.0"),
  env: { CODEX_PATH: cli, INITIAL_AGENT_MODE: "workspace-write", NO_BROWSER: "1" },
  sandboxed: true,
});

// These speak the protocol through an adapter, which runs the one the user
// installed.
const ADAPTED = new Map([
  ["claude", claude],
  ["codex", codex],
]);

// The agents that start by their name alone, of those on this machine.
export const installedAgents = () =>
  [...ADAPTED.keys()].filter((program) => Bun.which(program) !== null);

function found(program: string): string {
  const file = Bun.which(program);
  if (file === null) throw new Error(`the agent needs \`${program}\` on the PATH`);

  return file;
}

// An agent by its name, or by the command that starts it, such as "goose acp".
export async function agentCalled(text: string): Promise<Launch> {
  const [program, ...given] = text.trim().split(/\s+/) as [string, ...string[]];
  const name = path.basename(program);

  const adapted = given.length === 0 ? ADAPTED.get(program) : undefined;
  if (adapted) return { name, ...(await adapted(found(program))) };

  return { name, command: [found(program), ...given] };
}
