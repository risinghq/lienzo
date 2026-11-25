#!/usr/bin/env bun
import path from "node:path";
import { commands, run, type Project } from "./commands.ts";
import { serve } from "./mcp.ts";

function usage(): string {
  const lines = commands.flatMap((command) => [
    `  ${command.name}  ${command.does}`,
    ...Object.entries(command.params).map(([name, does]) => `      --${name}  ${does}`),
  ]);
  return [
    "lienzo <command> [--root DIR] [--class-attribute className|class] [--param value]...",
    "",
    ...lines,
    "  mcp  Serves the commands above to an agent, as MCP tools on stdio.",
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

async function main(): Promise<number> {
  const [name, ...rest] = process.argv.slice(2);
  if (!name || name === "help" || name === "--help") {
    console.log(usage());
    return 0;
  }
  const { root = ".", "class-attribute": attribute = "className", ...params } = flags(rest);
  if (attribute !== "className" && attribute !== "class") {
    throw new Error("--class-attribute is className or class");
  }
  const project: Project = { root: path.resolve(root), classAttribute: attribute };
  if (name === "mcp") {
    await serve(project);
    return await new Promise<number>((resolve) => process.stdin.on("close", () => resolve(0)));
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
