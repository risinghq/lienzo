import { afterAll, expect, test } from "bun:test";
import { replay } from "../src/capture/replay.ts";

let loads = 0;

const server = Bun.serve({
  port: 0,
  fetch(request) {
    const { pathname } = new URL(request.url);
    const page = (body: string) =>
      new Response(`<!doctype html><body>${body}</body>`, {
        headers: { "content-type": "text/html" },
      });

    if (pathname === "/list") {
      return page(`<button data-lz="a.tsx:1:1" onclick="this.textContent = 'done'">Item</button>
<button data-lz="a.tsx:1:1" onclick="this.textContent = 'done'">Item</button>
<input data-lz="a.tsx:2:1" oninput="document.title = this.value">`);
    }
    // Draws what differs from one load to the next.
    if (pathname === "/moving") return page(`<p data-lz="m.tsx:1:1">load ${loads++}</p>`);

    return new Response("no", { status: 404 });
  },
});

afterAll(() => server.stop(true));

const frame = (path: string, steps: object[]) =>
  ({ id: "f", path, steps, width: 300, height: 200 }) as Parameters<typeof replay>[1];

const cases: [string, string, object[], RegExp | true][] = [
  ["steps that find their targets", "/list", [{ do: "click", at: "a.tsx:1:1", nth: 1 }], true],
  [
    "a typed value and a key",
    "/list",
    [
      { do: "fill", at: "a.tsx:2:1", value: "ana" },
      { do: "press", at: "a.tsx:2:1", key: "Enter" },
    ],
    true,
  ],
  [
    "a repeated stamp with no nth",
    "/list",
    [{ do: "click", at: "a.tsx:1:1" }],
    /step 1 of frame "f": a.tsx:1:1 matches 2 elements/,
  ],
  [
    "an nth past the end",
    "/list",
    [{ do: "click", at: "a.tsx:1:1", nth: 2 }],
    /has no element 2 of 2/,
  ],
  ["a stamp the page lacks", "/list", [{ do: "click", at: "x.tsx:9:9" }], /matches 0 elements/],
  ["a page that differs between loads", "/moving", [], /does not draw the same twice/],
  ["a path the server lacks", "/gone", [], /answered 404/],
];

test.each(cases)(
  "replay: %s",
  async (_name, path, steps, expected) => {
    const result = await replay(server.url.origin, frame(path, steps));

    if (expected === true) expect(result).toEqual({ ok: true });
    else {
      expect(result.ok).toBe(false);
      expect((result as { reason: string }).reason).toMatch(expected);
    }
  },
  60_000,
);
