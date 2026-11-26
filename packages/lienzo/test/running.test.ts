import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdir, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { announce, canvasOf } from "../src/serve/running.ts";

const repo = path.resolve(import.meta.dir, "..");
const runtime = path.join(repo, ".tmp", `running-${process.pid}`);
const saved = process.env.XDG_RUNTIME_DIR;

beforeAll(async () => {
  await mkdir(runtime, { recursive: true });
  process.env.XDG_RUNTIME_DIR = runtime;
});

afterAll(async () => {
  // Assigning undefined would set the string "undefined".
  if (saved === undefined) delete process.env.XDG_RUNTIME_DIR;
  else process.env.XDG_RUNTIME_DIR = saved;
  await rm(runtime, { recursive: true, force: true });
});

test("a root's canvas is named until it is withdrawn, and a second one is refused", async () => {
  const withdraw = await announce("/work/site", "http://127.0.0.1:5173/__lienzo/");

  expect(await canvasOf("/work/site")).toBe("http://127.0.0.1:5173/__lienzo/");
  expect(await canvasOf("/work/other")).toBeUndefined();
  await expect(announce("/work/site", "http://127.0.0.1:5174/__lienzo/")).rejects.toThrow(
    "lienzo already serves /work/site at http://127.0.0.1:5173/__lienzo/",
  );

  await withdraw();
  expect(await canvasOf("/work/site")).toBeUndefined();
});

test("a canvas whose process died is forgotten", async () => {
  const gone = Bun.spawn(["true"]);
  await gone.exited;
  const folder = path.join(runtime, "lienzo");
  const withdraw = await announce("/work/dead", "http://127.0.0.1:5175/__lienzo/");
  const [file] = await readdir(folder);
  await Bun.write(
    path.join(folder, file!),
    JSON.stringify({ canvas: "http://127.0.0.1:5175/__lienzo/", pid: gone.pid }),
  );

  expect(await canvasOf("/work/dead")).toBeUndefined();
  expect(await readdir(folder)).toEqual([]);
  await withdraw();
});
