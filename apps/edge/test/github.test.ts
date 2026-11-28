import { afterEach, expect, test } from "bun:test";
import { appJwt, checkRun, openPullRequest, readToken } from "../src/github.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

async function pem(): Promise<{ pem: string; publicKey: CryptoKey }> {
  const pair = (await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const der = new Uint8Array(
    (await crypto.subtle.exportKey("pkcs8", pair.privateKey)) as ArrayBuffer,
  );
  const body = btoa(String.fromCharCode(...der));

  return {
    pem: `-----BEGIN PRIVATE KEY-----\n${body}\n-----END PRIVATE KEY-----`,
    publicKey: pair.publicKey,
  };
}

const unbase64url = (text: string) =>
  Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));

test("the App's JWT names the App, lasts under ten minutes, and verifies against its key", async () => {
  const { pem: key, publicKey } = await pem();
  const now = Date.UTC(2026, 10, 28);

  const [head, claims, signature] = (await appJwt("42", key, now)).split(".") as [
    string,
    string,
    string,
  ];
  const payload = JSON.parse(new TextDecoder().decode(unbase64url(claims)));

  expect(payload).toEqual({ iat: now / 1000 - 60, exp: now / 1000 + 540, iss: "42" });
  expect(
    await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      publicKey,
      unbase64url(signature),
      new TextEncoder().encode(`${head}.${claims}`),
    ),
  ).toBe(true);
});

test("a token is minted for one repository with read access, and none when the App is not installed", async () => {
  const { pem: key } = await pem();
  const calls: { url: string; body?: string }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url, body: init?.body as string | undefined });
    if (url.endsWith("/acme/gone/installation")) return new Response("{}", { status: 404 });
    if (url.endsWith("/installation")) return Response.json({ id: 7 });
    return Response.json({ token: "ghs_minted" });
  }) as unknown as typeof fetch;

  expect(await readToken({ id: "42", key }, "acme/site")).toBe("ghs_minted");
  expect(JSON.parse(calls[1]!.body!)).toEqual({
    repositories: ["site"],
    permissions: { contents: "read" },
  });
  expect(calls[1]!.url).toBe("https://api.github.com/app/installations/7/access_tokens");
  expect(await readToken({ id: "42", key }, "acme/gone")).toBeUndefined();
});

test("a proposal branches off the base, commits each file, and opens a pull request", async () => {
  const { pem: key } = await pem();
  const calls: { method: string; url: string; body?: string }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push({ method, url, body: init?.body as string | undefined });
    if (url.endsWith("/installation")) return Response.json({ id: 7 });
    if (url.endsWith("/access_tokens")) return Response.json({ token: "ghs_write" });
    if (url.includes("/git/ref/heads/main")) {
      return Response.json({ object: { sha: "b".repeat(40) } });
    }
    if (method === "GET") return new Response("{}", { status: 404 });
    if (url.endsWith("/pulls")) {
      return Response.json({ html_url: "https://github.com/acme/site/pull/9" });
    }
    return new Response("{}", { status: 201 });
  }) as unknown as typeof fetch;

  const url = await openPullRequest({ id: "42", key }, "acme/site", {
    base: "main",
    branch: "lienzo/edit-1",
    title: "Tighten the hero",
    body: "from the tab",
    files: [{ path: "src/hero.css", content: "a{b:c}é" }],
  });

  expect(url).toBe("https://github.com/acme/site/pull/9");
  expect(JSON.parse(calls[1]!.body!).permissions).toEqual({
    contents: "write",
    pull_requests: "write",
  });
  const put = calls.find((c) => c.method === "PUT")!;
  expect(put.url).toBe("https://api.github.com/repos/acme/site/contents/src/hero.css");
  expect(JSON.parse(put.body!).branch).toBe("lienzo/edit-1");
  const bytes = Uint8Array.from(atob(JSON.parse(put.body!).content), (c) => c.charCodeAt(0));
  expect(new TextDecoder().decode(bytes)).toBe("a{b:c}é");
  expect(JSON.parse(calls.at(-1)!.body!)).toEqual({
    title: "Tighten the hero",
    body: "from the tab",
    head: "lienzo/edit-1",
    base: "main",
  });
});

test("a check run asks for checks:write only and links the review", async () => {
  const { pem: key } = await pem();
  const calls: { url: string; body: string }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url, body: String(init?.body) });
    if (url.endsWith("/installation")) return Response.json({ id: 7 });
    if (url.endsWith("/access_tokens")) return Response.json({ token: "ghs_checks" });
    return new Response("{}", { status: 201 });
  }) as unknown as typeof fetch;
  const check = {
    title: "1 frame changed",
    summary: "home",
    url: "https://ui.rising.sh/review/a/b",
  };

  expect(await checkRun({ id: "42", key }, "acme/site", "a".repeat(40), check)).toBe(true);

  expect(JSON.parse(calls[1]!.body).permissions).toEqual({ checks: "write" });
  expect(calls[2]!.url).toBe("https://api.github.com/repos/acme/site/check-runs");
  expect(JSON.parse(calls[2]!.body)).toMatchObject({
    name: "lienzo",
    head_sha: "a".repeat(40),
    status: "completed",
    details_url: check.url,
    output: { title: check.title, summary: check.summary },
  });
});
