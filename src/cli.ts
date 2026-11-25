#!/usr/bin/env bun
import { commands, run } from "./commands.ts";
import { dev } from "./dev.ts";
import { serve } from "./mcp.ts";
import { loadProject } from "./project.ts";

function usage(): string {
  const lines = commands.flatMap((command) => [
    `  ${command.name}  ${command.does}`,
    ...Object.entries(command.params).map(([name, does]) => `      --${name}  ${does}`),
  ]);
  return [
    "lienzo <command> [--root DIR] [--class-attribute className|class] [--param value]...",
    "",
    "  dev  Starts the project's dev server and the canvas.",
    "      --port  port to listen on",
    "  mcp  Serves the commands below to an agent, as MCP tools on stdio.",
    ...lines,
  ].join("\n");
}

function flags(args: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let index = 0; index < args.length; index += 2) {
    const name = args[index]!;
    const value = args[index + 1];
    if (!name.startsWith("--") || value === undefined) throw new Error(`bad argument "${name}"`);
    out[name.slice(2)] = value;
  }
  return out;
}

const forever = () => new Promise<number>(() => {});

async function main(): Promise<number> {
  const [name, ...rest] = process.argv.slice(2);
  if (!name || name === "help" || name === "--help") {
    console.log(usage());
    return 0;
  }
  const { root = ".", "class-attribute": attribute, ...params } = flags(rest);
  if (attribute !== undefined && attribute !== "className" && attribute !== "class") {
    throw new Error("--class-attribute is className or class");
  }
  const project = await loadProject(root, attribute);
  if (name === "mcp") {
    await serve(project);
    return await new Promise<number>((resolve) => process.stdin.on("close", () => resolve(0)));
  }
  if (name === "dev") {
    const { canvas, site } = await dev(project, params.port ? Number(params.port) : undefined);
    console.log(`site    ${site}\ncanvas  ${canvas}`);
    return await forever();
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
