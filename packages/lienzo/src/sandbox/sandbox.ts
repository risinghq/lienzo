import type { Project } from "../project/project.ts";
import { loadConfig } from "../project/settings.ts";
import { dev, type Running } from "../serve/dev.ts";
import { forward, type Forwarded } from "./forward.ts";
import { installOf } from "./install.ts";

export type Sandboxed = { running: Running; forwarded: Forwarded };

// The env names the project needs that the sandbox was not given.
export function missingEnv(names: string[], env = process.env): string[] {
  return names.filter((name) => env[name] === undefined);
}

// The lines of a failed command's stderr a reason carries: a hosted session's
// stderr is a container log nobody reads, and the reason is what the person sees.
const REASON_LINES = 15;

async function install(root: string, configured?: string): Promise<void> {
  const { command, cwd } = await installOf(root, configured);
  const child = Bun.spawn(["sh", "-c", command], {
    cwd,
    env: process.env,
    stdio: ["ignore", "inherit", "pipe"],
  });

  let stderr = "";
  const decoder = new TextDecoder();
  for await (const chunk of child.stderr) {
    process.stderr.write(chunk);
    stderr += decoder.decode(chunk, { stream: true });
  }

  const code = await child.exited;
  if (code !== 0) throw new Error(withLast(`${command} exited with code ${code}`, stderr));
}

function withLast(reason: string, stderr: string): string {
  const tail = stderr.trim().split("\n").slice(-REASON_LINES).join("\n");

  return tail ? `${reason}:\n${tail}` : reason;
}

async function serve(project: Project): Promise<Running> {
  try {
    return await dev(project);
  } catch (error) {
    if (!(error instanceof Error) || typeof error.cause !== "string") throw error;
    throw new Error(withLast(error.message, error.cause), { cause: error });
  }
}

// What a hosted session runs in its container, in a clone of the project's
// repository: it installs the project, starts `dev`, and opens the dev server
// on the port. It refuses before it installs anything when an env name the
// project's config lists is not set.
export async function sandbox(
  project: Project,
  port: number,
  report: (step: "install" | "serve") => void = () => {},
): Promise<Sandboxed> {
  const config = await loadConfig(project.root);
  const missing = missingEnv(Object.keys(config.env));
  if (missing.length > 0) throw new Error(`the sandbox lacks env ${missing.join(", ")}`);

  report("install");
  await install(project.root, config.install);

  report("serve");
  const running = await serve(project);
  try {
    return { running, forwarded: await forward(port, new URL(running.site)) };
  } catch (error) {
    await running.close();
    throw error;
  }
}
