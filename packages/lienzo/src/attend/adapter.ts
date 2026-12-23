import { mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const FOLDER = path.join(
  process.env.XDG_CACHE_HOME ?? path.join(os.homedir(), ".cache"),
  "lienzo",
  "agents",
);

async function install(folder: string, name: string, version: string) {
  await mkdir(path.dirname(folder), { recursive: true });
  const making = await mkdtemp(`${folder}-`);

  try {
    await Bun.write(path.join(making, "package.json"), `{"private":true}`);
    // The optional packages are copies of the agent itself, hundreds of MB each.
    const adding = Bun.spawn(
      [process.execPath, "add", "--ignore-scripts", "--omit=optional", `${name}@${version}`],
      { cwd: making, stdout: "ignore", stderr: "pipe" },
    );
    const failed = await new Response(adding.stderr).text();
    if ((await adding.exited) !== 0) {
      throw new Error(`could not install ${name}: ${failed.trim()}`);
    }
    // Another lienzo may have put it there first.
    await rename(making, folder).catch(() => {});
  } finally {
    await rm(making, { recursive: true, force: true });
  }
}

// The command that runs an adapter, installed in lienzo's cache the first time.
export async function installed(name: string, version: string): Promise<string[]> {
  const folder = path.join(FOLDER, `${path.basename(name)}-${version}`);
  const at = path.join(folder, "node_modules", name);
  const manifest = path.join(at, "package.json");
  if (!(await Bun.file(manifest).exists())) {
    console.log(`agent   installing ${name}`);
    await install(folder, name, version);
  }

  const { bin } = (await Bun.file(manifest).json()) as { bin: Record<string, string> };

  return [process.execPath, path.join(at, Object.values(bin)[0]!)];
}
