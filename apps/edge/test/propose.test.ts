import { expect, test } from "bun:test";
import type { propose as Propose } from "../src/propose.ts";
import { deployed } from "./deployed.ts";

const propose = await deployed<typeof Propose>("propose.ts", "propose");

function page() {
  const links: { href: string; textContent: string | null }[] = [];
  const said = {
    textContent: "x" as string | null,
    append: (node: { href: string; textContent: string | null }) => links.push(node),
  };
  const button = {
    dataset: { id: "0123456789abcdef", base: "main" },
    onclick: undefined as unknown,
  };
  const makeLink = () => ({ href: "", textContent: null as string | null });
  const click = () => (button.onclick as () => Promise<void>)();

  return { links, said, button, makeLink, click };
}

test("proposing posts the session's changes on a branch named for it, and links the pull request", async () => {
  const { links, said, button, makeLink, click } = page();
  const sent: { url: string; body: unknown }[] = [];
  const send = (async (url: string, init: RequestInit) => {
    sent.push({ url, body: JSON.parse(String(init.body)) });

    return Response.json({ url: "https://github.com/acme/site/pull/1" });
  }) as unknown as typeof fetch;

  propose(button, said, () => "Wider button", send, makeLink);
  await click();

  expect(sent).toEqual([
    {
      url: "/sessions/0123456789abcdef/proposal",
      body: { base: "main", branch: "lienzo/01234567", title: "Wider button" },
    },
  ]);
  expect(links).toEqual([
    { href: "https://github.com/acme/site/pull/1", textContent: "Pull request opened" },
  ]);
});

test("a cancelled title sends nothing, and a refused proposal shows its reason", async () => {
  const { links, said, button, makeLink, click } = page();
  let calls = 0;
  const send = (async () => {
    calls++;

    return new Response("nothing changed", { status: 400 });
  }) as unknown as typeof fetch;

  propose(button, said, () => null, send, makeLink);
  await click();
  expect(calls).toBe(0);

  propose(button, said, () => "t", send, makeLink);
  await click();
  expect(said.textContent).toBe("nothing changed");
  expect(links).toEqual([]);
});
