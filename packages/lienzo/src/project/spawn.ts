import { textOf } from "./content.ts";

// `out` is the text of `bytes`.
export type Run = { ok: boolean; out: string; err: string; bytes: Uint8Array };

// Runs a program in a folder and collects what it printed. A program that is
// not installed is a failed run whose `err` says so, not a throw. Bun looks
// the program up on the PATH it started with unless `env` is passed, so the
// environment is passed to follow later changes to it.
export async function spawnIn(
  cwd: string,
  argv: string[],
  { env, input = "" }: { env?: Record<string, string>; input?: string } = {},
): Promise<Run> {
  let child: Bun.Subprocess<Uint8Array, "pipe", "pipe">;
  try {
    const io = { stdin: Buffer.from(input), stdout: "pipe", stderr: "pipe" } as const;
    child = Bun.spawn(argv, { cwd, env: { ...process.env, ...env }, ...io });
  } catch {
    const err = `${argv[0]} is not installed`;
    return { ok: false, out: "", err, bytes: new Uint8Array() };
  }

  const [bytes, err, code] = await Promise.all([
    new Response(child.stdout).bytes(),
    new Response(child.stderr).text(),
    child.exited,
  ]);

  return { ok: code === 0, out: textOf(bytes), err: err.trim(), bytes };
}
