import { chromium, type Browser, type Frame, type Page } from "playwright-core";

// What a person meets the first time they run lienzo on a project: does the
// canvas open on the project's own page, and does an edit reach the source and
// come back to the page.

export type FirstRun = {
  // From starting `lienzo dev` to an element on the canvas that has a source.
  openedMs: number | null;
  // The command that made the edit, and the file it changed.
  edited: string | null;
  // What lienzo answered on elements it would not edit.
  refused: string[];
  failure: string | null;
};

type Element = { id: string; tag: string; text: string };
type Answer = { ok: boolean; changed?: string[]; reason?: string };

const OPEN_MS = 90_000;
const EDIT_MS = 15_000;
const STOP_MS = 10_000;
const TRIED = 12;

const NEW_TEXT = "Edited on the canvas";
const NEW_CLASS = "first-run";

// Starts `lienzo dev` on a project and tells the canvas's address.
function startDev(lienzo: string, root: string) {
  const server = Bun.spawn([lienzo, "dev", "--root", root, "--port", "0"], {
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });

  let output = "";
  const listen = async (stream: ReadableStream<Uint8Array>) => {
    const decoder = new TextDecoder();
    for await (const chunk of stream) output += decoder.decode(chunk, { stream: true });
  };
  const heard = Promise.all([listen(server.stdout), listen(server.stderr)]);

  const canvas = async (): Promise<string> => {
    for (const deadline = Date.now() + OPEN_MS; Date.now() < deadline; await Bun.sleep(50)) {
      const address = /^canvas\s+(\S+)$/m.exec(output)?.[1];
      if (address) return address;
      if (server.exitCode !== null) break;
    }
    throw new Error("lienzo dev printed no canvas");
  };

  const stop = async () => {
    const kill = setTimeout(() => server.kill("SIGKILL"), STOP_MS);
    server.kill("SIGINT");
    await server.exited;
    clearTimeout(kill);
    await Promise.race([heard, Bun.sleep(1_000)]);
  };

  return { canvas, stop, output: () => output };
}

async function run(lienzo: string, root: string, name: string, params: string[]): Promise<Answer> {
  const command = Bun.spawn([lienzo, name, "--root", root, ...params], {
    stdout: "pipe",
    stderr: "pipe",
  });
  const [answer, error] = await Promise.all([
    new Response(command.stdout).text(),
    new Response(command.stderr).text(),
  ]);

  try {
    return JSON.parse(answer) as Answer;
  } catch {
    return { ok: false, reason: error.trim() || answer.trim() };
  }
}

// The first frame that shows an element lienzo knows the source of.
async function stampedFrame(page: Page): Promise<Frame> {
  for (const deadline = Date.now() + OPEN_MS; Date.now() < deadline; await Bun.sleep(50)) {
    for (const frame of page.frames().slice(1)) {
      const stamped = await frame
        .locator("body [data-lz]")
        .count()
        .catch(() => 0);
      if (stamped > 0) return frame;
    }
  }
  throw new Error("no element on the canvas has a source");
}

// Elements a person would click first: the ones in sight that hold only text.
function textsIn(frame: Frame): Promise<Element[]> {
  return frame.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("body [data-lz]")]
      .filter((element) => element.childElementCount === 0 && element.innerText?.trim())
      .filter((element) => element.checkVisibility())
      .map((element) => ({
        id: element.dataset.lz!,
        tag: element.localName,
        text: element.innerText.trim(),
      })),
  );
}

async function shows(frame: Frame, what: string): Promise<boolean> {
  return frame
    .locator(what)
    .first()
    .waitFor({ state: "attached", timeout: EDIT_MS })
    .then(
      () => true,
      () => false,
    );
}

// Tries a text, then a class, on each element until one edit lands.
async function firstEdit(lienzo: string, root: string, frame: Frame) {
  const refused: string[] = [];

  for (const { id, tag, text } of (await textsIn(frame)).slice(0, TRIED)) {
    const edits = [
      { name: "text.set", params: ["--text", NEW_TEXT], result: `text=${NEW_TEXT}` },
      { name: "class.set", params: ["--class", NEW_CLASS], result: `.${NEW_CLASS}` },
    ];

    for (const { name, params, result } of edits) {
      const answer = await run(lienzo, root, name, ["--at", id, ...params]);
      if (!answer.ok) {
        refused.push(`${name} <${tag}> "${text.slice(0, 40)}": ${answer.reason}`);
        continue;
      }

      const edited = `${name} ${answer.changed?.join(", ")}`;
      if (!(await shows(frame, result))) throw new Error(`${edited} never reached the page`);
      return { edited, refused };
    }
  }

  return { edited: null, refused };
}

// `lienzo` is the path of the executable. The edit stays in the project.
// `picture` is where a screenshot of the canvas goes.
export async function firstRun(lienzo: string, root: string, picture: string): Promise<FirstRun> {
  const started = performance.now();
  const server = startDev(lienzo, root);
  const seen: FirstRun = { openedMs: null, edited: null, refused: [], failure: null };
  let browser: Browser | undefined;
  let page: Page | undefined;

  try {
    const canvas = await server.canvas();
    browser = await chromium.launch({ channel: "chrome" });
    page = await browser.newPage({
      viewport: { width: 1400, height: 900 },
      ignoreHTTPSErrors: true,
    });
    await page.goto(canvas);

    const frame = await stampedFrame(page);
    seen.openedMs = Math.round(performance.now() - started);

    Object.assign(seen, await firstEdit(lienzo, root, frame));
    if (seen.edited === null) seen.failure = "lienzo edited none of the elements tried";
  } catch (error) {
    // Playwright follows its first line with the browser's whole command line.
    seen.failure = String(error).split("\n")[0]!;
  }

  await page?.screenshot({ path: picture }).catch(() => undefined);
  await browser?.close();
  await server.stop();

  if (seen.failure !== null) seen.failure += `\n${server.output().trim().slice(-2_000)}`;
  return seen;
}

// Runs on one project and prints what happened.
if (import.meta.main) {
  const [lienzo, root, picture] = process.argv.slice(2);
  if (!lienzo || !root || !picture) {
    throw new Error("usage: bun scripts/first-run.ts LIENZO ROOT PICTURE.png");
  }

  const seen = await firstRun(lienzo, root, picture);
  console.log(JSON.stringify(seen, null, 2));
  process.exit(seen.failure === null ? 0 : 1);
}
