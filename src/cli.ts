#!/usr/bin/env bun
import path from "node:path";
import { commands, type Project } from "./commands.ts";

function usage(): string {
  const lines = commands.flatMap((command) => [
    `  ${command.name}  ${command.does}`,
    ...Object.entries(command.params).map(([name, does]) => `      --${name}  ${does}`),
  ]);
  return [
    "lienzo <command> [--root DIR] [--class-attribute className|class] [--param value]...",
    "",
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

async function main(): Promise<number> {
  const [name, ...rest] = process.argv.slice(2);
  const command = commands.find((candidate) => candidate.name === name);
  if (!command) {
    console.log(usage());
    return name ? 2 : 0;
  }
  const { root = ".", "class-attribute": attribute = "className", ...params } = flags(rest);
  if (attribute !== "className" && attribute !== "class") {
    throw new Error("--class-attribute is className or class");
  }
  const project: Project = { root: path.resolve(root), classAttribute: attribute };
  const result = await command.run(project, params);
  console.log(JSON.stringify(result));
  return result.ok ? 0 : 1;
}

try {
  process.exit(await main());
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(2);
}
