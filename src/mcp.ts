import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { commands, run } from "./commands.ts";
import type { Project } from "./project.ts";

// Serves every command in the registry as an MCP tool on stdio, so an agent
// reaches exactly what the CLI and the canvas reach.
export async function serve(project: Project): Promise<void> {
  const server = new McpServer({ name: "lienzo", version: "0.0.0" });
  for (const command of commands) {
    const shape = Object.fromEntries(
      Object.entries(command.params).map(([name, does]) => [name, z.string().describe(does)]),
    );
    server.registerTool(
      command.name,
      { description: command.does, inputSchema: shape },
      async (params) => {
        const result = await run(project, command.name, params as Record<string, string>);
        return { content: [{ type: "text", text: JSON.stringify(result) }], isError: !result.ok };
      },
    );
  }
  await server.connect(new StdioServerTransport());
}
