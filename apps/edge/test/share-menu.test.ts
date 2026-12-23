import { expect, test } from "bun:test";
import type { shareMenu as ShareMenu } from "../src/share-menu.ts";
import { deployed } from "./deployed.ts";

const shareMenu = await deployed<typeof ShareMenu>("share-menu.ts", "shareMenu");

function page(answer: () => Response, clipboard = true, sure = true) {
  const seen = { sent: [] as string[], copied: [] as string[], shown: [] as string[], reloads: 0 };
  const said = { textContent: "" as string | null };
  const menu = { dataset: { id: "abc" }, onclick: undefined as unknown };
  shareMenu(
    menu,
    said,
    (async (url: string, init: RequestInit) => {
      seen.sent.push(`${url} ${init.body}`);

      return answer();
    }) as unknown as typeof fetch,
    async (text) => {
      if (!clipboard) throw new Error("not allowed");
      seen.copied.push(text);
    },
    (_message, text) => seen.shown.push(text),
    () => sure,
    () => seen.reloads++,
  );
  const click = (dataset: object) =>
    (menu.onclick as (event: object) => Promise<void>)({ target: { dataset } });

  return { seen, said, click };
}

test("a link of the chosen role is copied, or shown where the clipboard is refused", async () => {
  const answer = () => Response.json({ link: "https://a.test/enter" });
  const allowed = page(answer);
  await allowed.click({ role: "viewer" });
  expect(allowed.seen.sent).toEqual(['/hosts/abc/link {"role":"viewer"}']);
  expect(allowed.seen.copied).toEqual(["https://a.test/enter"]);
  expect(allowed.said.textContent).toContain("24 hours");

  const refused = page(answer, false);
  await refused.click({ role: "viewer" });
  expect(refused.seen.shown).toEqual(["https://a.test/enter"]);
});

test("an agent's command carries the address and the token", async () => {
  const { seen, click } = page(() => Response.json({ mcp: "https://a.test/mcp", token: "lza_x" }));

  await click({ role: "agent" });

  expect(seen.copied[0]).toContain("https://a.test/mcp");
  expect(seen.copied[0]).toContain("Bearer lza_x");
});

test("revoking asks first, then opens the page again, and a refusal shows its reason", async () => {
  const kept = page(() => Response.json({ ok: true }), true, false);
  await kept.click({ revoke: "" });
  expect(kept.seen.sent).toEqual([]);

  const revoked = page(() => Response.json({ ok: true }));
  await revoked.click({ revoke: "" });
  expect(revoked.seen.sent).toEqual(["/hosts/abc/revoke {}"]);
  expect(revoked.seen.reloads).toBe(1);

  const failed = page(() => new Response("no such host of yours", { status: 404 }));
  await failed.click({ revoke: "" });
  expect(failed.said.textContent).toBe("no such host of yours");
  expect(failed.seen.reloads).toBe(0);
});
