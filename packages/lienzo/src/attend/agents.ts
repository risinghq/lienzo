import path from "node:path";
import { COMMITTING } from "../protocol.ts";

const CLI = path.resolve(import.meta.dir, "../cli.ts");

// The MCP server gives the agent its name, so that the canvas shows one name
// for the note it took and for its edits.
const serverOf = (name: string, canvas: string) => ({
  command: process.execPath,
  args: [CLI, "mcp", "--canvas", canvas, "--as", name],
});

// A note never commits: that stays with a person.
const WITHHELD = [...COMMITTING];

// Claude without its shell and web tools. It edits the project's files and
// calls lienzo, and anything else it asks for is refused.
function claude(canvas: string): string[] {
  const servers = { mcpServers: { lienzo: serverOf("claude", canvas) } };
  const withheld = WITHHELD.map((name) => `mcp__lienzo__${name.replace(".", "_")}`);

  return [
    "claude",
    "--print",
    "--restricted",
    "--strict-mcp-config",
    `--mcp-config=${JSON.stringify(servers)}`,
    "--permission-mode=acceptEdits",
    "--permission-prompts=none",
    "--allowedTools=mcp__lienzo",
    `--disallowedTools=${withheld.join(",")}`,
  ];
}

// Codex in its own sandbox, which writes only in the project and has no
// network. The MCP server runs outside it. JSON strings and lists are TOML too.
function codex(canvas: string): string[] {
  const server = {
    ...serverOf("codex", canvas),
    default_tools_approval_mode: "approve",
    disabled_tools: WITHHELD,
  };

  return [
    "codex",
    "exec",
    "--sandbox=workspace-write",
    "--skip-git-repo-check",
    ...Object.entries(server).flatMap(([key, value]) => [
      "-c",
      `mcp_servers.lienzo.${key}=${JSON.stringify(value)}`,
    ]),
    "-",
  ];
}

const AGENTS = { claude, codex };
export type AgentName = keyof typeof AGENTS;

export function agentCalled(name: string): AgentName {
  if (!Object.hasOwn(AGENTS, name)) {
    throw new Error(`--agent is ${Object.keys(AGENTS).join(" or ")}, not "${name}"`);
  }
  if (Bun.which(name) === null) throw new Error(`--agent ${name} needs \`${name}\` on the PATH`);

  return name as AgentName;
}

// The command that runs an agent once, from the root of the canvas's project. It reads its prompt on
// stdin and prints its last message on stdout.
export const commandOf = (name: AgentName, canvas: string) => AGENTS[name](canvas);
