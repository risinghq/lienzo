import { afterAll, beforeAll, expect, test } from "bun:test";
import { cp, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { commands } from "../src/commands/registry.ts";

const repo = path.resolve(import.meta.dir, "..");
const root = path.join(repo, ".tmp", `mcp-${process.pid}`);
const client = new Client({ name: "test", version: "0" });

beforeAll(async () => {
  await mkdir(root, { recursive: true });
  await cp(path.join(repo, "fixture", "react"), root, { recursive: true });
  await client.connect(
    new StdioClientTransport({
      command: "bun",
      args: [path.join(repo, "src/cli.ts"), "mcp", "--root", root],
    }),
  );
}, 60_000);

afterAll(async () => {
  await client.close();
  await rm(root, { recursive: true, force: true });
});

async function call(name: string, args: Record<string, string>) {
  const reply = await client.callTool({ name, arguments: args });
  const [first] = reply.content as { text: string }[];
  return { isError: reply.isError ?? false, result: JSON.parse(first!.text) };
}

test("the server lists every command", async () => {
  const { tools } = await client.listTools();
  expect(tools.map((tool) => tool.name).sort()).toEqual(commands.map((one) => one.name).sort());
});

test("an agent reads an element, edits it, and reads the edit back", async () => {
  const at = "src/App.tsx:18:7";
  expect((await call("element.get", { at })).result.data).toEqual({
    tag: "p",
    classes: "",
    text: "No classes yet",
  });
  expect((await call("text.set", { at, text: "Listo" })).result.changed).toEqual(["src/App.tsx"]);
  await call("class.set", { at, class: "mt-4" });
  expect((await call("element.get", { at })).result.data).toEqual({
    tag: "p",
    classes: "mt-4",
    text: "Listo",
  });
  expect(await Bun.file(path.join(root, "src/App.tsx")).text()).toContain(
    `<p className="mt-4" id="plain">Listo</p>`,
  );
});

test("a refusal comes back as a tool error with its reason", async () => {
  const reply = await call("text.set", { at: "src/App.tsx:9:5", text: "x" });
  expect(reply.isError).toBe(true);
  expect(reply.result.reason).toBe("<main> holds elements or expressions, not only text");
});
