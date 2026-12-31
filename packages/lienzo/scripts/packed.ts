import { mkdir, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { firstRun } from "./first-run.ts";

// Installs a packed lienzo as a user would and runs it on a new project of each
// framework, from the framework's own generator. The checkout can work while
// the package does not: Node treats files under node_modules differently.
//
//   bun scripts/packed.ts lienzo.tgz

const GENERATORS: Record<string, string[]> = {
  vite: ["create-vite@latest", "vite", "--template", "react-ts", "--no-interactive"],
  sveltekit: ["sv@latest", "create", "sveltekit"].concat(
    ["--template", "minimal", "--types", "ts"],
    ["--no-add-ons", "--no-install"],
  ),
  astro: ["create-astro@latest", "astro", "--template", "basics"].concat(
    ["--no-install", "--no-git", "--skip-houston"],
    ["--yes"],
  ),
  next: ["create-next-app@latest", "next", "--yes", "--use-bun", "--skip-install"],
};

async function sh(command: string[], cwd: string) {
  const running = Bun.spawn(command, { cwd, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
  const [out, error] = await Promise.all([
    new Response(running.stdout).text(),
    new Response(running.stderr).text(),
  ]);

  if ((await running.exited) !== 0) throw new Error(`${command.join(" ")}\n${out}${error}`);
}

async function installed(tarball: string, folder: string): Promise<string> {
  await mkdir(folder);
  await Bun.write(path.join(folder, "package.json"), "{}");
  await sh(["bun", "add", tarball], folder);

  return path.join(folder, "node_modules/.bin/lienzo");
}

async function check(framework: string, lienzo: string, work: string): Promise<boolean> {
  const root = path.join(work, framework);

  try {
    await sh(["bunx", ...GENERATORS[framework]!], work);
    await sh(["bun", "install"], root);
  } catch (error) {
    console.log(`${framework}  could not be created\n${error}`);
    return false;
  }

  const { openedMs, edited, failure } = await firstRun(lienzo, root, `${root}.png`);
  console.log(`${framework}  ${failure ?? `opened in ${openedMs} ms, ${edited}`}`);
  return failure === null;
}

const tarball = process.argv[2];
if (!tarball) throw new Error("usage: bun scripts/packed.ts TARBALL");

const work = await mkdtemp(path.join(os.tmpdir(), "lienzo-packed-"));
const lienzo = await installed(path.resolve(tarball), path.join(work, "tool"));
const passed = await Promise.all(
  Object.keys(GENERATORS).map((framework) => check(framework, lienzo, work)),
);

if (passed.every(Boolean)) await rm(work, { recursive: true, force: true });
else console.log(`kept ${work}`);

process.exit(passed.every(Boolean) ? 0 : 1);
