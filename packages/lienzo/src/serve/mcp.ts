import type { IncomingMessage, ServerResponse } from "node:http";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import type { Command, Params } from "../commands/command.ts";
import { commands } from "../commands/registry.ts";
import type { Result } from "../protocol.ts";

export type Runner = (name: string, params: Params) => Promise<Result>;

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

function serverOf(runner: Runner): McpServer {
  const server = new McpServer({ name: "lienzo", version: "0.0.0" });

  for (const command of commands) {
    const config = { description: command.does, inputSchema: schemaOf(command) };

    server.registerTool(command.name, config, async (params) => {
      const result = await runner(command.name, params as Params);
      const text = JSON.stringify(result);

      return { content: [{ type: "text", text }], isError: !result.ok };
    });
  }

  return server;
}

// Serves every command in the registry as an MCP tool on stdio, so an agent
// reaches exactly what the CLI and the canvas reach. `runner` says where a call
// runs: this project's canvas, or a canvas at an address.
export async function serve(runner: Runner): Promise<void> {
  await serverOf(runner).connect(new StdioServerTransport());
}

// Answers one MCP request over HTTP with the same tools. It keeps no session:
// each request gets its own server, so the dev server holds nothing between
// calls and a restart loses nothing.
export async function serveHttp(
  runner: Runner,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  response.on("close", () => void transport.close());

  await serverOf(runner).connect(transport);
  await transport.handleRequest(request, response);
}
