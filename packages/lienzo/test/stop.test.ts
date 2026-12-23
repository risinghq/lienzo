import { afterEach, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const CLI = path.join(import.meta.dir, "../src/cli.ts");
const cleanups: (() => unknown)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

// Starts a server of the CLI on a free port and waits for its address.
async function started(...args: string[]) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "lienzo-stop-"));
  const child = Bun.spawn(["bun", CLI, ...args, "--port", "0", "--work", dir, "--root", dir], {
    stdout: "pipe",
    stderr: "inherit",
  });
  cleanups.push(
    () => child.kill("SIGKILL"),
    () => rm(dir, { recursive: true, force: true }),
  );

  const { value } = await child.stdout.getReader().read();
  const url = new TextDecoder().decode(value).match(/http\S+/)![0];

  return { child, url };
}

// Exit code 0 and no signal code: the process heard the signal. As the first
// process of a container it would otherwise ignore it.
test("a session server ends when it is told to stop", async () => {
  const { child } = await started("session");
  child.kill("SIGTERM");

  expect(await child.exited).toBe(0);
  expect(child.signalCode).toBeNull();
}, 15_000);

test("a job server told to stop answers the running job, then ends", async () => {
  const asked = Promise.withResolvers<void>();
  const repository = Bun.serve({
    port: 0,
    async fetch() {
      asked.resolve();
      await Bun.sleep(1_000);
      return new Response("no such repository", { status: 404 });
    },
  });
  cleanups.push(() => repository.stop(true));

  const { child, url } = await started("job-server");
  const answer = fetch(new URL("/run", url), {
    method: "POST",
    body: JSON.stringify({ repo: `${repository.url.href}a.git`, sha: "0".repeat(40), root: "" }),
  });
  await asked.promise;
  child.kill("SIGTERM");

  expect((await answer).status).toBe(422);
  expect((await fetch(new URL("/manifests/none", url))).status).toBe(404);
  expect(await child.exited).toBe(0);
}, 20_000);
