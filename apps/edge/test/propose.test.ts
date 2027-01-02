import { expect, test } from "bun:test";
import type { propose as Propose } from "../src/views/propose.ts";
import { deployed } from "./deployed.ts";

const propose = await deployed<typeof Propose>("views/propose.ts", "propose");

function page(answer: () => Response | Promise<Response>) {
  const sent: { url: string; body: unknown }[] = [];
  const links: { href: string; textContent: string | null }[] = [];
  const said = {
    textContent: "" as string | null,
    append: (node: { href: string; textContent: string | null }) => links.push(node),
  };
  const form = {
    dataset: { id: "0123456789abcdef", base: "main" },
    elements: { namedItem: () => ({ value: "Wider button" }) },
    onsubmit: undefined as unknown,
  };
  const send = (async (url: string, init: RequestInit) => {
    sent.push({ url, body: JSON.parse(String(init.body)) });

    return answer();
  }) as unknown as typeof fetch;

  propose(form, said, send, () => ({ href: "", textContent: null }));
  const submit = () =>
    (form.onsubmit as (event: object) => Promise<void>)({
      submitter: null,
      preventDefault: () => {},
    });

  return { sent, links, said, submit };
}

test("proposing posts the session's changes on a branch named for it, and links the pull request", async () => {
  const { sent, links, submit } = page(() =>
    Response.json({ url: "https://github.com/acme/site/pull/1" }),
  );

  await submit();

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

test("a second press waits for the first, and a refused proposal shows its reason", async () => {
  const { sent, links, said, submit } = page(
    () => new Response("nothing changed", { status: 400 }),
  );

  await Promise.all([submit(), submit()]);
  expect(sent).toHaveLength(1);
  expect(said.textContent).toBe("nothing changed");
  expect(links).toEqual([]);

  await submit();
  expect(sent).toHaveLength(2);
});
