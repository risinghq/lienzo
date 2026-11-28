import type { Driver, Sandbox, Spec } from "./sessions.ts";

// Marks the containers this cloud started, so a restart can remove the ones
// whose sessions it no longer knows.
const LABEL = "lienzo.cloud";
const PORT = 8080;
const READY_MS = 10 * 60 * 1000;
const PROVIDES = [
  "GH_TOKEN",
  "GIT_AUTHOR_NAME",
  "GIT_AUTHOR_EMAIL",
  "GIT_COMMITTER_NAME",
  "GIT_COMMITTER_EMAIL",
] as const;

// Runs in the image as `sh -c SCRIPT sh REPO BRANCH FOLDER`. gh lends git the
// user's token, so the clone and the pull request act as the user.
const SCRIPT = `set -e
gh auth setup-git
git clone --quiet --depth 1 --branch "$2" "https://github.com/$1.git" repo
exec lienzo sandbox --root "repo/$3" --port ${PORT}`;

type Ran = { code: number; out: string; err: string };

async function docker(args: string[], env?: Record<string, string>): Promise<Ran> {
  const child = Bun.spawn(["docker", ...args], {
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const [out, err, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);

  return { code, out: out.trim(), err: err.trim() };
}

async function must(args: string[], env?: Record<string, string>): Promise<string> {
  const ran = await docker(args, env);
  if (ran.code !== 0) throw new Error(ran.err || `docker ${args[0]} exited with code ${ran.code}`);

  return ran.out;
}

async function running(id: string): Promise<boolean> {
  return (await docker(["inspect", "-f", "{{.State.Running}}", id])).out === "true";
}

// Waits until the canvas answers, or fails with the container's last lines
// once it has stopped.
async function ready(id: string, target: URL): Promise<void> {
  for (const deadline = Date.now() + READY_MS; Date.now() < deadline; await Bun.sleep(1000)) {
    const answer = await fetch(new URL("/__lienzo/api/project", target)).catch(() => undefined);
    if (answer?.ok) return;
    if (!(await running(id))) {
      const logs = await docker(["logs", "--tail", "20", id]);
      throw new Error(`the sandbox stopped:\n${`${logs.out}\n${logs.err}`.trim()}`);
    }
  }
  throw new Error("the sandbox did not answer in 10 minutes");
}

export function dockerDriver(image: string): Driver {
  return {
    provides: PROVIDES,

    async start(spec: Spec): Promise<Sandbox> {
      const { user } = spec;
      const email = `${user.id}+${user.login}@users.noreply.github.com`;
      // Values pass in docker's env and only the names in its arguments.
      const env: Record<string, string> = {
        ...spec.env,
        GH_TOKEN: spec.token,
        GIT_AUTHOR_NAME: user.name,
        GIT_AUTHOR_EMAIL: email,
        GIT_COMMITTER_NAME: user.name,
        GIT_COMMITTER_EMAIL: email,
      };
      const names = Object.keys(env).flatMap((name) => ["-e", name]);
      const run = ["run", "-d", "--label", LABEL, "-p", `127.0.0.1::${PORT}`, ...names, image];
      const script = ["sh", "-c", SCRIPT, "sh", spec.repo, spec.branch, spec.folder];
      const id = await must([...run, ...script], env);
      const stop = async () => void (await docker(["rm", "-f", id]));
      try {
        const published = await must(["port", id, `${PORT}/tcp`]);
        const target = new URL(`http://${published.split("\n")[0]}/`);
        await ready(id, target);

        return { target, stop };
      } catch (error) {
        await stop();
        throw error;
      }
    },

    async clear() {
      const ids = await must(["ps", "-aq", "--filter", `label=${LABEL}`]);
      if (ids) await must(["rm", "-f", ...ids.split("\n")]);
    },
  };
}
