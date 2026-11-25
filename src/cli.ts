#!/usr/bin/env bun
import { commands, run } from "./commands/registry.ts";
import { loadProject } from "./project/project.ts";
import { dev } from "./serve/dev.ts";
import { serve } from "./serve/mcp.ts";

function usage(): string {
  const listed = commands.flatMap((command) => [
    `  ${command.name}  ${command.does}`,
    ...Object.entries(command.params).map(([name, does]) => `      --${name}  ${does}`),
    ...Object.entries(command.optional ?? {}).map(([name, does]) => `      [--${name}]  ${does}`),
  ]);

  return [
    "lienzo <command> [--root DIR] [--class-attribute className|class] [--param value]...",
    "",
    "  dev  Starts the project's dev server and the canvas.",
    "      --port  port to listen on",
    "  mcp  Serves the commands below to an agent, as MCP tools on stdio.",
    ...listed,
  ].join("\n");
}

function flagsOf(args: string[]): Record<string, string> {
  const flags: Record<string, string> = {};

  for (let index = 0; index < args.length; index += 2) {
    const name = args[index]!;
    const value = args[index + 1];

    if (!name.startsWith("--") || value === undefined) throw new Error(`bad argument "${name}"`);
    flags[name.slice(2)] = value;
  }

  return flags;
}

function untilClosed(stream: NodeJS.ReadStream): Promise<void> {
  return new Promise((resolve) => stream.on("close", resolve));
}

async function main(): Promise<number> {
  const [name, ...rest] = process.argv.slice(2);

  if (!name || name === "help" || name === "--help") {
    console.log(usage());
    return 0;
  }

  const { root = ".", "class-attribute": attribute, ...params } = flagsOf(rest);
  if (attribute !== undefined && attribute !== "className" && attribute !== "class") {
    throw new Error("--class-attribute is className or class");
  }

  const project = await loadProject(root, attribute);

  if (name === "mcp") {
    await serve(project);
    await untilClosed(process.stdin);
    return 0;
  }

  if (name === "dev") {
    const { canvas, site } = await dev(project, params.port ? Number(params.port) : undefined);
    console.log(`site    ${site}\ncanvas  ${canvas}`);

    // The server runs until the process is stopped.
    return await new Promise<number>(() => {});
  }

  const result = await run(project, name, params);
  console.log(JSON.stringify(result));

  return result.ok ? 0 : 1;
}

try {
  process.exit(await main());
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(2);
}
