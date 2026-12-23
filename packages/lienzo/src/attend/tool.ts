import type { ToolCallUpdate } from "@agentclientprotocol/sdk";

type OwnCall = { tool: string; input: Record<string, unknown> };

const PREFIX = "mcp__lienzo__";

// The lienzo tool a call is to, by the name its command has. Claude names the
// tool, with `_` for each dot. Codex marks the call as one to an MCP server and
// gives the server's name.
export function ownCallOf({ name, rawInput, _meta }: ToolCallUpdate): OwnCall | undefined {
  const raw = (rawInput ?? {}) as Record<string, unknown>;
  if (name?.startsWith(PREFIX)) {
    return { tool: name.slice(PREFIX.length).replaceAll("_", "."), input: raw };
  }
  if (_meta?.is_mcp_tool_call !== true || raw.server !== "lienzo") return undefined;

  return { tool: String(raw.tool), input: (raw.arguments ?? {}) as Record<string, unknown> };
}
