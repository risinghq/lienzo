import { afterAll, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { loadProject } from "../src/project/project.ts";
import { loadConfig } from "../src/project/settings.ts";
import { forward } from "../src/sandbox/forward.ts";
import { installOf } from "../src/checkout/install.ts";
import { missingEnv, sandbox } from "../src/sandbox/sandbox.ts";

const scratch = await mkdtemp(path.join(os.tmpdir(), "lienzo-sandbox-"));
afterAll(() => rm(scratch, { recursive: true, force: true }));

let made = 0;

// A repository in scratch, with the files given, and its path.
async function repoWith(files: Record<string, string>): Promise<string> {
  const root = path.join(scratch, String(made++));
  await mkdir(path.join(root, ".git"), { recursive: true });
  for (const [name, content] of Object.entries(files)) {
    await Bun.write(path.join(root, name), content);
  }

  return root;
}

test("a project without lienzo.json gets the defaults", async () => {
  expect(await loadConfig(await repoWith({}))).toEqual({
    dev: "dev",
    build: "build",
    env: {},
    output: "dist",
    frames: [{ id: "home", path: "/", steps: [], width: 1280, height: 800 }],
  });
});

const needs = (env: unknown) => JSON.stringify({ env });

test.each([
  { name: "a file that is not JSON", text: "{ dev: ", problem: "lienzo.json is not JSON" },
  { name: "an unknown field", text: '{"devv":"start"}', problem: "lienzo.json: Unrecognized key" },
  { name: "an empty script", text: '{"dev":"  "}', problem: "lienzo.json: dev:" },
  {
    name: "a bad env name",
    text: needs({ "A-B": { description: "x" } }),
    problem: "lienzo.json: env.A-B: is not an env name",
  },
  {
    name: "an env value nobody describes",
    text: needs({ A: {} }),
    problem: "lienzo.json: env.A.description:",
  },
  {
    name: "env docs that are not a web page",
    text: needs({ A: { description: "x", docs: "javascript:alert(1)" } }),
    problem: "lienzo.json: env.A.docs: Invalid URL",
  },
  {
    name: "env as a list of names",
    text: needs(["A"]),
    problem: "lienzo.json: env: Invalid input",
  },
])("lienzo.json with $name is refused", async ({ text, problem }) => {
  const root = await repoWith({ "lienzo.json": text });

  await expect(loadConfig(root)).rejects.toThrow(problem);
});

test.each([
  { lock: "bun.lock", command: "bun install --frozen-lockfile" },
  { lock: "package-lock.json", command: "npm ci" },
])("$lock installs with $command", async ({ lock, command }) => {
  const root = await repoWith({ [lock]: "" });

  expect(await installOf(root)).toEqual({ command, cwd: root });
});

test("a workspace app installs its own packages and the root's, at the lockfile", async () => {
  const root = await repoWith({
    "package.json": JSON.stringify({ workspaces: ["sites/*"] }),
    "sites/linear/package.json": JSON.stringify({ name: "linear" }),
    "examples/one/package.json": JSON.stringify({ name: "one" }),
  });
  await Bun.$`bun install --lockfile-only`.cwd(root).quiet();

  const command = "bun install --frozen-lockfile";
  expect(await installOf(path.join(root, "sites", "linear"))).toEqual({
    command: `${command} --filter ./ --filter ./sites/linear`,
    cwd: root,
  });

  // A folder the lockfile does not know gets everything the root has.
  expect(await installOf(path.join(root, "examples", "one"))).toEqual({ command, cwd: root });
});

test("a lockfile above the repository is not the project's", async () => {
  const outer = await repoWith({ "bun.lock": "" });
  const inner = path.join(outer, "vendor");
  await mkdir(path.join(inner, ".git"), { recursive: true });

  await expect(installOf(inner)).rejects.toThrow("no lockfile at or above the project");
  expect(await installOf(inner, "make deps")).toEqual({ command: "make deps", cwd: inner });
});

test("a pnpm lockfile needs the install named", async () => {
  const root = await repoWith({ "pnpm-lock.yaml": "" });

  await expect(installOf(root)).rejects.toThrow("pnpm-lock.yaml has no default install");
  expect(await installOf(root, "pnpm install --frozen-lockfile")).toEqual({
    command: "pnpm install --frozen-lockfile",
    cwd: root,
  });
});

test("missingEnv lists the names the env lacks", () => {
  expect(missingEnv(["A", "B", "C"], { A: "1", C: "" })).toEqual(["B"]);
});

test("the sandbox refuses before it installs when env is missing", async () => {
  const root = await repoWith({
    "package.json": "{}",
    "lienzo.json": JSON.stringify({
      install: "touch installed",
      env: { LIENZO_TEST_ABSENT: { description: "absent on purpose" } },
    }),
  });

  await expect(sandbox(await loadProject(root), 0)).rejects.toThrow(
    "the sandbox lacks env LIENZO_TEST_ABSENT",
  );
  expect(await Bun.file(path.join(root, "installed")).exists()).toBe(false);
});

test("the sandbox stops when the install fails, and says what it printed", async () => {
  const command = "echo registry unreachable >&2; exit 3";
  const root = await repoWith({
    "package.json": "{}",
    "lienzo.json": JSON.stringify({ install: command }),
  });

  await expect(sandbox(await loadProject(root), 0)).rejects.toThrow(
    `${command} exited with code 3:\nregistry unreachable`,
  );
});

test.each([
  { listen: "127.0.0.1", host: "localhost" },
  { listen: "::1", host: "[::1]" },
])("forward passes requests through to a target at $host", async ({ listen, host }) => {
  const target = Bun.serve({
    hostname: listen,
    port: 0,
    fetch: async (request) => new Response(`got ${await request.text()}`),
  });
  const forwarded = await forward(0, new URL(`http://${host}:${target.port}/`));

  try {
    const response = await fetch(`http://127.0.0.1:${forwarded.port}/`, {
      method: "POST",
      body: "hola",
    });
    expect(await response.text()).toBe("got hola");
  } finally {
    await forwarded.close();
    await target.stop(true);
  }
});
