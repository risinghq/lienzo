import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import type { Command } from "../commands/command.ts";
import { commands } from "../commands/registry.ts";
import type { Project } from "../project/project.ts";
import { runCommand } from "./running.ts";

function schemaOf(command: Command) {
  const fields: Record<string, z.ZodString | z.ZodOptional<z.ZodString>> = {};

  for (const [name, does] of Object.entries(command.params)) {
    fields[name] = z.string().describe(does);
  }
  for (const [name, does] of Object.entries(command.optional ?? {})) {
    fields[name] = z.string().optional().describe(does);
  }

  return fields;
}

// Serves every command in the registry as an MCP tool on stdio, so an agent
// reaches exactly what the CLI and the canvas reach.
export async function serve(project: Project): Promise<void> {
  const server = new McpServer({ name: "lienzo", version: "0.0.0" });

  for (const command of commands) {
    const config = { description: command.does, inputSchema: schemaOf(command) };

    server.registerTool(command.name, config, async (params) => {
      const result = await runCommand(project, command.name, params as Record<string, string>);
      const text = JSON.stringify(result);

      return { content: [{ type: "text", text }], isError: !result.ok };
    });
  }

  await server.connect(new StdioServerTransport());
}
