import { afterAll, beforeEach, expect, test } from "bun:test";
import { GUEST } from "../src/protocol.ts";
import { exchange } from "../src/share/exchange.ts";
import { bytesOf, type Frame, type ResponseHead } from "../src/share/frame.ts";

let reached: string[] = [];
let guest: string | null = null;
const site = Bun.serve({
  port: 0,
  fetch(request) {
    reached.push(new URL(request.url).pathname);
    guest = request.headers.get(GUEST);
    return Response.json({ ok: true, changed: [] });
  },
});
beforeEach(() => void (reached = []));
afterAll(() => site.stop(true));

const RUN = "/__lienzo/api/run";
const MCP = "/__lienzo/mcp";
const COMMIT = { name: "change.commit", params: { message: "Wider button" } };

const toolCall = (id: number, name: string, message: string) => ({
  jsonrpc: "2.0",
  id,
  method: "tools/call",
  params: { name, arguments: { message } },
});

async function relay(path: string, body: unknown, answer: boolean) {
  const sent: Frame[] = [];
  const asked: string[][] = [];
  const connection = exchange({
    site: site.url.origin,
    approve: async (...question) => {
      asked.push(question);
      return answer;
    },
    send: (frame) => void sent.push(frame),
  });
  await connection.receive({
    head: { id: 7, method: "POST", path, headers: [["content-type", "application/json"]] },
    body: bytesOf(JSON.stringify(body)),
  });
  const [reply] = sent as Frame<ResponseHead>[];

  return { asked, reply: JSON.parse(new TextDecoder().decode(reply!.body)) };
}

test.each([
  ["the run route", RUN],
  ["a path that resolves to the run route", "/__lienzo/mcp/../api/./run?x=1"],
])("a commit through %s waits for the developer's yes", async (_, path) => {
  const refused = await relay(path, COMMIT, false);
  expect(refused.asked).toEqual([["change.commit", "Wider button"]]);
  expect(refused.reply).toMatchObject({ ok: false });
  expect(reached).toEqual([]);

  expect((await relay(path, COMMIT, true)).reply).toMatchObject({ ok: true });
  expect(reached).toEqual([RUN]);
});

test("an agent's commit waits for the developer's yes", async () => {
  const call = toolCall(3, "change.propose", "Wider button");

  const refused = await relay(MCP, call, false);
  expect(refused.asked).toEqual([["change.propose", "Wider button"]]);
  expect(refused.reply).toMatchObject({ id: 3, result: { isError: true } });
  expect(reached).toEqual([]);

  await relay(MCP, call, true);
  expect(reached).toEqual([MCP]);
});

test("a commit among an agent's other calls holds all of them back", async () => {
  const batch = [toolCall(1, "text.set", ""), toolCall(2, "change.commit", "Wider button")];

  const refused = await relay(MCP, batch, false);
  expect(refused.asked).toHaveLength(1);
  expect(refused.reply).toMatchObject([{ id: 1 }, { id: 2 }]);
  expect(reached).toEqual([]);
});

test("an edit asks nothing, and reaches the dev server as a guest's", async () => {
  const edit = await relay(RUN, { name: "text.set", params: { message: "x" } }, false);
  const agent = await relay(MCP, toolCall(1, "text.set", ""), false);

  expect([...edit.asked, ...agent.asked]).toEqual([]);
  expect(reached).toEqual([RUN, MCP]);
  expect(guest).toBe("1");
});
