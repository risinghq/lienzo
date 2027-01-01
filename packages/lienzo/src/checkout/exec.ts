// The lines of a failed command's stderr a reason carries. A container's log is
// read by nobody, and the reason is what a person sees.
const REASON_LINES = 15;

export function withLast(reason: string, stderr: string): string {
  const tail = stderr.trim().split("\n").slice(-REASON_LINES).join("\n");

  return tail ? `${reason}:\n${tail}` : reason;
}

type Terms = {
  env?: Record<string, string>;
  // Prints what the command says while it runs, on stderr.
  isShown?: boolean;
};

// Runs a command to its end, and throws the last it said when it fails.
export async function exec(cwd: string, command: string[], { env, isShown = false }: Terms = {}) {
  const child = Bun.spawn(command, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["ignore", isShown ? process.stderr.fd : "ignore", "pipe"],
  });

  let stderr = "";
  const decoder = new TextDecoder();
  for await (const chunk of child.stderr) {
    if (isShown) process.stderr.write(chunk);
    stderr += decoder.decode(chunk, { stream: true });
  }

  const code = await child.exited;
  if (code === 0) return;

  throw new Error(withLast(`${command.join(" ")} exited with code ${code}`, stderr));
}
