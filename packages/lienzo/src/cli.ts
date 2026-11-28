#!/usr/bin/env bun
import { manifestPath } from "./capture/manifest.ts";
import { review } from "./capture/review.ts";
import { snap } from "./capture/snap.ts";
import { commands } from "./commands/registry.ts";
import { loadProject } from "./project/project.ts";
import { sandbox } from "./sandbox/sandbox.ts";
import { build } from "./serve/build.ts";
import { dev } from "./serve/dev.ts";
import { serve } from "./serve/mcp.ts";
import { runCommand } from "./serve/running.ts";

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
    "  build  Builds the project as it ships, with each element stamped with its source.",
    "  snap  Builds the project, captures each frame twice, and writes a manifest of PNG hashes.",
    "  review  Compares this commit's capture with its merge-base's and writes a page of the differences.",
    "      --base  ref to compare against, origin/HEAD by default",
    "  sandbox  Installs the project, starts its dev server, and opens it on every interface.",
    "      --port  port to open",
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
    const running = await dev(project, params.port ? Number(params.port) : undefined);
    console.log(`site    ${running.site}\ncanvas  ${running.canvas}`);

    return await running.exited;
  }

  if (name === "build") return await build(project);

  if (name === "snap") {
    const snapped = await snap(project);
    if (!snapped.ok) {
      console.error(snapped.reason);
      return 1;
    }

    const file = manifestPath(project.root, snapped.manifest.commit);
    console.log(`${Object.keys(snapped.manifest.frames).length} frames  ${file}`);
    return 0;
  }

  if (name === "review") {
    const reviewed = await review(project.root, params.base ?? "origin/HEAD");
    if (!reviewed.ok) {
      console.error(reviewed.reason);
      return 1;
    }

    console.log(`${reviewed.check.title}\n${reviewed.check.summary}`);
    return 0;
  }

  if (name === "sandbox") {
    if (!params.port) throw new Error("sandbox needs --port");
    const { running, forwarded } = await sandbox(project, Number(params.port));
    const canvas = new URL(new URL(running.canvas).pathname, `http://localhost:${forwarded.port}`);
    console.log(`canvas  ${canvas.href}`);

    return await running.exited;
  }

  const result = await runCommand(project, name, params);
  console.log(JSON.stringify(result));

  return result.ok ? 0 : 1;
}

try {
  process.exit(await main());
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(2);
}
