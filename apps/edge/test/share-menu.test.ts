import { expect, test } from "bun:test";
import type { shareMenu as ShareMenu } from "../src/views/share-menu.ts";
import { deployed } from "./deployed.ts";

const shareMenu = await deployed<typeof ShareMenu>("views/share-menu.ts", "shareMenu");

const button = (role?: string) => {
  const attributes = new Map<string, string>();

  return {
    attributes,
    dataset: { role },
    setAttribute: (name: string, value: string) => void attributes.set(name, value),
    removeAttribute: (name: string) => void attributes.delete(name),
  };
};

function page(answer: () => Response, clipboard = true) {
  const seen = { sent: [] as string[], copied: [] as string[], reloads: 0, closed: 0 };
  const said = { textContent: "" as string | null };
  const byHand = { hidden: true, value: "", select: () => {} };
  const menu = { dataset: { id: "abc" }, onclick: undefined as unknown };
  const question = { onsubmit: undefined as unknown, hidePopover: () => void seen.closed++ };
  shareMenu(
    menu,
    question,
    said,
    byHand,
    (async (url: string, init: RequestInit) => {
      seen.sent.push(`${url} ${init.body}`);

      return answer();
    }) as unknown as typeof fetch,
    async (text) => {
      if (!clipboard) throw new Error("not allowed");
      seen.copied.push(text);
    },
    () => seen.reloads++,
  );
  const press = (target: object) => (menu.onclick as (event: object) => Promise<void>)({ target });
  const revoke = () =>
    (question.onsubmit as (event: object) => Promise<void>)({
      submitter: button(),
      preventDefault: () => {},
    });

  return { seen, said, byHand, press, revoke };
}

test("a link of the chosen role is copied, or shown where the clipboard is refused", async () => {
  const answer = () => Response.json({ link: "https://a.test/enter" });
  const allowed = page(answer);
  await allowed.press(button("viewer"));
  expect(allowed.seen.sent).toEqual(['/hosts/abc/link {"role":"viewer"}']);
  expect(allowed.seen.copied).toEqual(["https://a.test/enter"]);
  expect(allowed.said.textContent).toContain("24 hours");
  expect(allowed.byHand.hidden).toBe(true);

  const refused = page(answer, false);
  await refused.press(button("viewer"));
  expect(refused.byHand).toMatchObject({ hidden: false, value: "https://a.test/enter" });
});

test("an agent's command carries the address and the token", async () => {
  const { seen, press } = page(() => Response.json({ mcp: "https://a.test/mcp", token: "lza_x" }));

  await press(button("agent"));

  expect(seen.copied[0]).toContain("https://a.test/mcp");
  expect(seen.copied[0]).toContain("Bearer lza_x");
});

test("a second press waits for the first, whose button is busy meanwhile", async () => {
  const { seen, press } = page(() => Response.json({ link: "https://a.test/enter" }));
  const pressed = button("viewer");

  const first = press(pressed);
  expect(pressed.attributes.get("aria-busy")).toBe("true");
  await Promise.all([first, press(button("editor"))]);

  expect(seen.sent).toHaveLength(1);
  expect(pressed.attributes.has("aria-busy")).toBe(false);
});

test("a lost request says so, and the next press goes through", async () => {
  let isLost = true;
  const { seen, said, press } = page(() => {
    if (isLost) throw new TypeError("Failed to fetch");

    return Response.json({ link: "https://a.test/enter" });
  });

  await press(button("viewer"));
  expect(said.textContent).toContain("Try again");

  isLost = false;
  await press(button("viewer"));
  expect(seen.copied).toHaveLength(1);
});

test("revoking opens the page again, and a refusal shows its reason in the menu", async () => {
  const revoked = page(() => Response.json({ ok: true }));
  await revoked.revoke();
  expect(revoked.seen.sent).toEqual(["/hosts/abc/revoke {}"]);
  expect(revoked.seen).toMatchObject({ reloads: 1, closed: 0 });

  const failed = page(() => new Response("no such host of yours", { status: 404 }));
  await failed.revoke();
  expect(failed.said.textContent).toBe("no such host of yours");
  expect(failed.seen).toMatchObject({ reloads: 0, closed: 1 });
});
