import { expect, test } from "bun:test";
import type { startCanvas as StartCanvas } from "../src/views/scripts.ts";
import { deployed } from "./deployed.ts";

const startCanvas = await deployed<typeof StartCanvas>("views/scripts.ts", "startCanvas");

const item = (step: string) => {
  const attributes = new Map<string, string>();

  return {
    attributes,
    dataset: { step } as { step: string; done?: string },
    setAttribute: (name: string, value: string) => void attributes.set(name, value),
    removeAttribute: (name: string) => void attributes.delete(name),
  };
};

// The page of a session whose container goes through `reports`, one for each
// question, and whose start then ends as `end` says.
async function run(reports: (string | null)[], end: () => Response) {
  const steps = ["machine", "clone", "install", "serve"].map(item);
  const said = { textContent: "Waiting" as string | null };
  const seen: string[] = [];
  let reloads = 0;
  const started = Promise.withResolvers<void>();

  const send = async (path: string) => {
    if (path.endsWith("/start")) return started.promise.then(end);

    return Response.json({ step: reports.shift() ?? null });
  };
  const wait = async () => {
    const current = steps.find(({ attributes }) => attributes.has("aria-current"));
    if (current) seen.push(current.dataset.step);
    if (reports.length === 0) started.resolve();
    await Bun.sleep(0);
  };

  await startCanvas(
    "/session/abc",
    said,
    steps,
    send as unknown as typeof fetch,
    () => reloads++,
    wait,
  );

  return { steps, said, seen, reloads };
}

test("the page marks each step as the container reaches it, then shows the canvas", async () => {
  const { steps, seen, reloads } = await run([null, "clone", "serve"], () => new Response("{}"));

  expect(seen).toEqual(["clone", "serve"]);
  expect(steps.map(({ dataset }) => dataset.done)).toEqual(["", "", "", undefined]);
  expect(reloads).toBe(1);
});

test("a lost start stops every step and says what to do", async () => {
  const { steps, said, reloads } = await run(["clone"], () => {
    throw new TypeError("Failed to fetch");
  });

  expect(steps.some(({ attributes }) => attributes.has("aria-current"))).toBe(false);
  expect(said.textContent).toContain("Reload the page");
  expect(reloads).toBe(0);
});
