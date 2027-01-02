import { afterAll, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { agentHeaders } from "../src/client/agent.ts";
import { FILES_CHANGED } from "../src/protocol.ts";
import { loadProject } from "../src/project/project.ts";
import { dev, serverOf, type Running } from "../src/serve/dev.ts";
import { uncached } from "../src/serve/uncached.ts";
import { repo } from "./canvas.ts";

const nuxt = { nuxt: "4.0.0" };
const next = { next: "16.0.0" };

test.each([
  { name: "no dev script", script: undefined, server: "config" },
  { name: "Vite's CLI", script: "vite --mode staging", server: "script" },
  { name: "a script that renders its own pages", script: "bun server.ts", server: "script" },
  { name: "a Nuxt project with no dev script", script: undefined, needs: nuxt, server: "nuxt" },
  { name: "Nuxt's own dev command", script: "nuxt dev", needs: nuxt, server: "nuxt" },
  {
    name: "nuxi's dev command with a flag",
    script: "nuxi dev --host",
    needs: nuxt,
    server: "nuxt",
  },
  { name: "Nuxt on another root", script: "nuxi dev apps/site", needs: nuxt, server: "script" },
  { name: "Nuxt's build command", script: "nuxt build", needs: nuxt, server: "script" },
  {
    name: "a Nuxt project's own server script",
    script: "bun server.ts",
    needs: nuxt,
    server: "script",
  },
  { name: "a Next project with no dev script", script: undefined, needs: next, server: "next" },
  {
    name: "Next's dev command with a flag",
    script: "next dev --webpack",
    needs: next,
    server: "next",
  },
  {
    name: "Next's dev command after a migration",
    script: "bun run db:migrate && next dev",
    needs: next,
    server: "next",
  },
  { name: "Next's start command", script: "next start", needs: next, server: "script" },
])("$name is served from $server", ({ script, needs, server }) => {
  expect(serverOf(script, needs)).toBe(server);
});

test("lienzo's Nuxt module drops the cache rules and keeps the others", () => {
  const rules = {
    "/": { swr: 300 },
    "/cursos/**": { isr: true, headers: { "x-a": "1" } },
    "/pedido/**": { cache: false, ssr: false },
  };

  expect(uncached(rules)).toEqual({
    "/": {},
    "/cursos/**": { headers: { "x-a": "1" } },
    "/pedido/**": { ssr: false },
  });
});

test("close() resolves on a server that has already stopped", async () => {
  const running = await dev(await loadProject(path.join(repo, "fixture", "react")), 0);

  await running.close();
  await running.close();
}, 30_000);

// The shell between `dev` and Vite passes on only the environment, and the
// command beside Vite outlives it. The mode reaches the page only if Vite's
// own flags do, and the header would keep the page out of the canvas.
test("a script that wraps Vite keeps its flags, serves the canvas and stops whole", async () => {
  const config = `export default {
    define: { MODE: "import.meta.env.MODE" },
    server: { headers: { "X-Frame-Options": "DENY", "X-Kept": "yes" } },
  };\n`;
  const running = await serveFixture("plain", undefined, {
    "package.json": JSON.stringify({
      name: "fixture-plain",
      type: "module",
      scripts: { dev: "sh -c 'sleep 600 & vite --mode staging; wait'" },
    }),
    "vite.config.js": config,
    "index.html": `<!doctype html><h1>Hello</h1><p>%MODE%</p>`,
  });

  try {
    const response = await fetch(running.site);
    expect(await response.text()).toContain("<p>staging</p>");
    expect(response.headers.get("x-kept")).toBe("yes");
    expect(response.headers.has("x-frame-options")).toBe(false);
  } finally {
    await running.close();
  }
}, 30_000);

// The frames of a canvas ask for a changed module at the same moment, and Vite
// marks the address with `t`, so the first answer may serve them all.
test("a module asked for with t is served for the frames to share, and any other stays uncached", async () => {
  const running = await serveFixture("plain", undefined, {
    "package.json": JSON.stringify({
      name: "fixture-plain",
      type: "module",
      scripts: { dev: "vite" },
    }),
    "index.html": `<!doctype html><script type="module" src="/src/main.ts"></script>`,
    "src/main.ts": `export const here = true;`,
  });

  try {
    const changed = await fetch(new URL("/src/main.ts?t=1000", running.site));
    expect(changed.status).toBe(200);
    expect(changed.headers.get("cache-control")).toBe("private, max-age=5");

    const first = await fetch(new URL("/src/main.ts", running.site));
    expect(first.headers.get("cache-control")).toBe("no-cache");
  } finally {
    await running.close();
  }
}, 30_000);

const copies: (() => Promise<void>)[] = [];

// `dev` serves a copy of a fixture, so its generated files stay out of the
// fixture itself.
async function serveFixture(
  fixture: string,
  wait?: number,
  files: Record<string, string> = {},
): Promise<Running & { root: string }> {
  const root = path.join(repo, ".tmp", `dev-${fixture}-${process.pid}-${copies.length}`);
  await mkdir(root, { recursive: true });
  const source = path.join(repo, "fixture", fixture);
  if (existsSync(source)) {
    await cp(source, root, { recursive: true });
  }
  for (const [name, content] of Object.entries(files)) {
    await Bun.write(path.join(root, name), content);
  }
  copies.push(() => rm(root, { recursive: true, force: true }));

  return { ...(await dev(await loadProject(root), 0, wait)), root };
}

afterAll(async () => {
  for (const clean of copies) await clean();
});

test("a Nuxt project's pages carry data-lz", async () => {
  const running = await serveFixture("nuxt");

  try {
    const page = await (await fetch(running.site)).text();
    expect(page).toContain('data-lz="app/app.vue#');
  } finally {
    await running.close();
  }
}, 120_000);

// `astro dev` runs as the project's script, and Astro creates its Vite
// server through the preload. Port 0 asks for any free one, which is never the
// 4321 of Astro's own config. Started by an agent, Astro leaves its server
// behind and exits unless lienzo tells it not to, whatever stands before it.
test.each(["astro dev", "SITE_DATA=data astro dev"])(
  "the pages of an Astro project served by `%s` carry data-lz and run their scripts",
  async (script) => {
    const manifest = await Bun.file(path.join(repo, "fixture", "astro", "package.json")).json();
    const running = await serveFixture("astro", undefined, {
      "package.json": JSON.stringify({ ...manifest, scripts: { dev: script } }),
    });

    try {
      expect(new URL(running.site).port).not.toBe("4321");
      const page = await (await fetch(running.site)).text();
      expect(page).toContain('data-lz="src/pages/index.astro#');
      expect(page).toContain('data-lz="src/components/Card.astro#');

      const [, source] = /<script type="module" src="([^"]+type=script[^"]+)"/.exec(page) ?? [];
      const code = await (await fetch(new URL(source!, running.site))).text();
      expect(code).toContain("greet(document)");
    } finally {
      await running.close();
    }
  },
  120_000,
);

// Turbopack by default, and webpack when the script asks for it. The last
// script runs another Node server beside Next's, which serves no canvas.
const beside = `node -e "require('http').createServer().listen(0)"`;
test.each([
  { bundler: "Turbopack", script: "next dev" },
  { bundler: "webpack", script: "next dev --webpack" },
  { bundler: "a script of several commands", script: `echo migrated && ${beside} & next dev` },
])(
  "a Next project's pages carry data-lz under $bundler",
  async ({ script }) => {
    const manifest = await Bun.file(path.join(repo, "fixture", "next", "package.json")).json();
    const running = await serveFixture("next", undefined, {
      "package.json": JSON.stringify({ ...manifest, scripts: { dev: script } }),
    });

    try {
      const page = await (await fetch(running.site)).text();
      expect(page).toContain('data-lz="app/page.tsx#');
      expect(page).toContain('data-lz="app/Card.tsx#');

      const info = await (await fetch(new URL("api/project", running.canvas))).json();
      expect(info).toMatchObject({ classAttribute: "className", client: null });
    } finally {
      await running.close();
    }
  },
  120_000,
);

// Writes the text of the paragraph in the React fixture, as the canvas does.
async function setText({ canvas }: Running, text: string) {
  const call = { name: "text.set", params: { at: "src/App.tsx:18:7", text } };
  const reply = await fetch(new URL("api/run", canvas), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(call),
  });
  expect(await reply.json()).toMatchObject({ ok: true });
}

// A page that loads right after an edit shows it, however fast the edits come.
test("the server gives the text of the last edit as soon as it is made", async () => {
  const running = await serveFixture("react");
  const app = new URL("src/App.tsx", running.site);
  const served = async () => (await fetch(app)).text();

  try {
    await served();

    for (const text of ["First", "Second", "Third", "Fourth"]) {
      await setText(running, text);
      expect(await served()).toContain(`"${text}"`);
    }
  } finally {
    await running.close();
  }
}, 60_000);

// Holds back Vite's client in the page, so it connects only after the edit was
// reported to the pages open by then.
test("a page that connects after an edit it did not get shows it", async () => {
  const running = await serveFixture("react");
  const browser = await chromium.launch({ channel: "chrome" });

  try {
    const page = await browser.newPage();
    const { promise: isReported, resolve: letConnect } = Promise.withResolvers<void>();
    await page.route("**/@vite/client", async (route) => {
      await isReported;
      await route.continue();
    });

    const holdsApp = page.waitForResponse("**/src/App.tsx");
    await page.goto(running.site, { waitUntil: "commit" });
    await (await holdsApp).finished();

    // An agent listens as a page does: the event reaching it is when the edit
    // was reported to everyone open by then.
    const stream = await fetch(new URL("api/events", running.canvas), {
      headers: agentHeaders("ear"),
    });
    const reported = (async () => {
      let text = "";
      for await (const chunk of stream.body!.pipeThrough(new TextDecoderStream())) {
        if ((text += chunk).includes(`event: ${FILES_CHANGED}`)) return;
      }
    })();

    await setText(running, "Later");
    await reported;
    letConnect();

    await page.getByText("Later").waitFor({ timeout: 10_000 });
  } finally {
    await browser.close();
    await running.close();
  }
}, 60_000);

// Holds back the module that changes, so Vite's client hears of the change
// before the module has run, and ignores it.
test("a page still loading at an edit shows it", async () => {
  const running = await serveFixture("react");
  const browser = await chromium.launch({ channel: "chrome" });

  try {
    const page = await browser.newPage();
    const { promise: isConnected, resolve: connected } = Promise.withResolvers<void>();
    const { promise: isHeard, resolve: heard } = Promise.withResolvers<void>();
    page.on("websocket", (socket) =>
      socket.on("framereceived", ({ payload }) => {
        const { type } = JSON.parse(String(payload)) as { type: string };
        if (type === "connected") connected();
        if (type === "update") heard();
      }),
    );
    const { promise: isBuilt, resolve: built } = Promise.withResolvers<void>();
    await page.route("**/src/App.tsx", async (route) => {
      const response = await route.fetch();
      built();
      await isHeard;
      await route.fulfill({ response });
    });

    await page.goto(running.site, { waitUntil: "commit" });
    await Promise.all([isBuilt, isConnected]);
    await setText(running, "Later");

    await page.getByText("Later").waitFor({ timeout: 10_000 });
  } finally {
    await browser.close();
    await running.close();
  }
}, 60_000);

// Holds the report of the text "Second" until a page that opened after that
// edit has asked for its modules, and holds the style, and so the page, past
// the report. The browser still has the answer for the text "First".
const reportsLate = `
import { readFile } from "node:fs/promises";
import { setTimeout as pass } from "node:timers/promises";
import react from "@vitejs/plugin-react";

const asked = Promise.withResolvers();
const isSecond = async () =>
  (await readFile(new URL("src/App.tsx", import.meta.url), "utf8")).includes("Second");

const late = {
  name: "late",
  configureServer(server) {
    server.middlewares.use(async (request, response, next) => {
      if (request.url.startsWith("/src/style.css") && (await isSecond())) {
        asked.resolve();
        await pass(500);
      }
      next();
    });
  },
  async hotUpdate() {
    if (await isSecond()) await asked.promise;
  },
};

export default { plugins: [react(), late] };
`;

test("a page that opens between an edit and its report shows the edit", async () => {
  const running = await serveFixture("react", undefined, { "vite.config.ts": reportsLate });
  const browser = await chromium.launch({ channel: "chrome" });

  try {
    const page = await browser.newPage();
    await page.goto(running.site);
    await setText(running, "First");
    await page.getByText("First").waitFor({ timeout: 10_000 });

    await setText(running, "Second");
    await page.goto(running.site, { waitUntil: "commit" });

    await page.getByText("Second").waitFor({ timeout: 10_000 });
  } finally {
    await browser.close();
    await running.close();
  }
}, 60_000);

// Saves the file again while Vite builds the text "Later", and lets that build
// go on once Vite has had time to report the change.
const savesDuringBuild = `
import { once } from "node:events";
import { writeFile } from "node:fs/promises";
import { setTimeout as pass } from "node:timers/promises";
import react from "@vitejs/plugin-react";

let watcher;
const slow = {
  name: "slow",
  enforce: "post",
  configureServer(server) {
    watcher = server.watcher;
  },
  async transform(code, id) {
    if (!id.endsWith("/src/App.tsx") || !code.includes('"Later"')) return;

    // The watcher drops a change within 50 ms of the one before.
    await pass(100);
    const changed = once(watcher, "change");
    const text = await this.fs.readFile(id, { encoding: "utf8" });
    await writeFile(id, text.replace("Later", "Latest"));
    await changed;
    await pass(300);
  },
};

export default { plugins: [react(), slow] };
`;

test("a page keeps the later of two edits when the first still builds at the second", async () => {
  const running = await serveFixture("react", undefined, { "vite.config.ts": savesDuringBuild });
  const browser = await chromium.launch({ channel: "chrome" });

  try {
    const page = await browser.newPage();
    const ran: string[] = [];
    await page.exposeFunction("ran", (text: string) => ran.push(text));
    await page.route(/\/src\/App\.tsx\?t=/, async (route) => {
      const response = await route.fetch();
      const body = await response.text();
      const text = body.match(/"(Later|Latest)"/)?.[1];
      await route.fulfill({ response, body: `${body}\nwindow.ran("${text}");` });
    });
    const isConnected = page.waitForEvent("console", (message) =>
      message.text().includes("[vite] connected"),
    );
    await page.goto(running.site);
    await isConnected;

    await setText(running, "Later");
    await page.getByText("Latest").waitFor({ timeout: 5_000 });

    expect(ran).toEqual(["Later", "Latest"]);
  } finally {
    await browser.close();
    await running.close();
  }
}, 30_000);

// The CLI finds the canvas `dev` announced for the root, so the canvas can
// undo an agent's edit.
test("an edit the CLI makes while dev runs joins the canvas's undo history", async () => {
  const running = await serveFixture("react");
  const root = running.root;
  const app = path.join(root, "src/App.tsx");
  const before = await Bun.file(app).text();

  try {
    const edit = Bun.spawnSync([
      "bun",
      path.join(repo, "src/cli.ts"),
      "text.set",
      "--root",
      root,
      "--at",
      "src/App.tsx:18:7",
      "--text",
      "Listo",
    ]);
    expect(edit.exitCode).toBe(0);
    expect(await Bun.file(app).text()).toContain(">Listo</p>");

    const undo = await fetch(new URL("api/undo", running.canvas), { method: "POST" });
    expect(await undo.json()).toEqual({ ok: true, changed: ["src/App.tsx"] });
    expect(await Bun.file(app).text()).toBe(before);

    const selection = Bun.spawnSync([
      "bun",
      path.join(repo, "src/cli.ts"),
      "selection.get",
      "--root",
      root,
    ]);
    expect(JSON.parse(selection.stdout.toString())).toEqual({
      ok: false,
      reason: "no canvas is open",
    });

    await expect(dev(await loadProject(root), 0)).rejects.toThrow(
      `lienzo already serves ${root} at ${running.canvas}`,
    );
  } finally {
    await running.close();
  }
}, 60_000);

test("a dev script that serves no server lienzo can reach fails in the bound", async () => {
  const running = serveFixture("plain", 3_000, {
    "package.json": JSON.stringify({
      name: "fixture-plain",
      scripts: { dev: "bun server.ts" },
    }),
    "server.ts": `Bun.serve({ port: 0, fetch: () => new Response("hi") });\n`,
  });

  await expect(running).rejects.toThrow("no server serving /__lienzo/ listened within 3s");
}, 30_000);

// Outside this repository no folder above has a node_modules, where Bun would
// take Vite from its own cache.
test("dev serves a project with nothing installed", async () => {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), "lienzo-bare-")));
  copies.push(() => rm(root, { recursive: true, force: true }));
  await Bun.write(path.join(root, "index.html"), "<!doctype html><h1>Hello</h1>");

  const running = await dev(await loadProject(root), 0, 10_000);
  try {
    expect(await (await fetch(running.site)).text()).toContain("<h1>Hello</h1>");
    expect((await fetch(running.canvas)).status).toBe(200);
  } finally {
    await running.close();
  }
}, 20_000);

test("dev runs the script lienzo.json names", async () => {
  const running = serveFixture("plain", 30_000, {
    "package.json": JSON.stringify({
      name: "fixture-plain",
      scripts: { dev: "vite", serve: "bun -e 'process.exit(4)'" },
    }),
    "lienzo.json": JSON.stringify({ dev: "serve" }),
  });

  await expect(running).rejects.toThrow("the dev server exited with code 4");
}, 30_000);

test("dev refuses a script lienzo.json names that package.json lacks", async () => {
  const running = serveFixture("plain", 30_000, {
    "package.json": JSON.stringify({ name: "fixture-plain", scripts: { dev: "vite" } }),
    "lienzo.json": JSON.stringify({ dev: "start" }),
  });

  await expect(running).rejects.toThrow(
    'lienzo.json names the script "start", which package.json lacks',
  );
}, 30_000);

test("a dev script that ends fails before the bound", async () => {
  const running = serveFixture("plain", 30_000, {
    "package.json": JSON.stringify({
      name: "fixture-plain",
      scripts: { dev: "bun -e 'process.exit(0)'" },
    }),
  });

  await expect(running).rejects.toThrow("the dev server exited with code 0");
}, 30_000);
