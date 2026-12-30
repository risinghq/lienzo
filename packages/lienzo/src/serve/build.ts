import path from "node:path";
import { CONFIG } from "../project/config.ts";
import { packed, type Project } from "../project/project.ts";
import { loadConfig } from "../project/settings.ts";
import { BUILD, OWN_VITE, PROJECT } from "./env.ts";

const PRELOAD = path.join(import.meta.dir, "preload.ts");
const VITE_BUILD = path.join(import.meta.dir, "vite-build.ts");

async function scriptOf(root: string, name: string): Promise<string | undefined> {
  const manifest = Bun.file(path.join(root, "package.json"));
  if (!(await manifest.exists())) return undefined;

  const { scripts } = (await manifest.json()) as { scripts?: Record<string, unknown> };
  const script = scripts?.[name];

  return typeof script === "string" ? script : undefined;
}

// Builds the project as it ships, with every element stamped with its source
// location. The project's own `build` script runs, so its own steps run too,
// and each Vite build in them gets lienzo's plugin. A project with no script
// of that name builds from its Vite config. The output is the project's own,
// where its build puts it. Returns the build's exit code.
export async function build(project: Project): Promise<number> {
  const { build: name } = await loadConfig(project.root);
  const text = await scriptOf(project.root, name);
  if (text === undefined && name !== "build") {
    throw new Error(`${CONFIG} names the script "${name}", which package.json lacks`);
  }

  const command =
    text === undefined ? [...OWN_VITE, VITE_BUILD] : ["bun", "--bun", "run", "--no-orphans", name];
  const preload = `--preload=${PRELOAD}`;
  const child = Bun.spawn(command, {
    cwd: project.root,
    env: {
      ...process.env,
      NODE_ENV: "production",
      [BUILD]: "1",
      [PROJECT]: packed(project),
      BUN_OPTIONS: [process.env.BUN_OPTIONS, preload].filter(Boolean).join(" "),
    },
    stdio: ["inherit", "inherit", "inherit"],
  });

  return child.exited;
}
