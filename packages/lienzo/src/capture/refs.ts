export async function git(root: string, ...args: string[]): Promise<string> {
  const run = Bun.spawn(["git", ...args], { cwd: root, stdout: "pipe", stderr: "ignore" });
  const [text, code] = await Promise.all([new Response(run.stdout).text(), run.exited]);

  return code === 0 ? text.trim() : "";
}

// The commit a capture is filed under: HEAD when the tracked files are clean,
// else "working", which never serves as a baseline.
export async function commitOf(root: string): Promise<string> {
  const head = await git(root, "rev-parse", "HEAD");
  const dirty = (await git(root, "status", "--porcelain", "--untracked-files=no")) !== "";

  return head && !dirty ? head : "working";
}

// The commit a branch left its base at, or "" when git has none.
export async function mergeBase(root: string, base: string): Promise<string> {
  return await git(root, "merge-base", base, "HEAD");
}
