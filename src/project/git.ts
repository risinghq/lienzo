// The git calls lienzo makes, run in the project's root. A project in a
// monorepo is a folder of the repository, so paths stay relative to the root.

type Run = { ok: boolean; out: string; err: string };

async function git(root: string, args: string[]): Promise<Run> {
  const child = Bun.spawn(["git", ...args], { cwd: root, stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);

  return { ok: code === 0, out, err: err.trim() };
}

// Whether the root is in a repository that has a commit to compare with.
export async function hasHead(root: string): Promise<boolean> {
  return (await git(root, ["rev-parse", "--verify", "--quiet", "HEAD"])).ok;
}

// The file's text in the last commit, or undefined when it has none there.
export async function headText(root: string, file: string): Promise<string | undefined> {
  const shown = await git(root, ["show", `HEAD:./${file}`]);

  return shown.ok ? shown.out : undefined;
}

// The file's changes since the last commit, as `git diff` writes them.
export async function diffOf(root: string, file: string): Promise<string> {
  return (await git(root, ["diff", "--no-color", "--no-ext-diff", "HEAD", "--", file])).out;
}

// Commits the files as they stand, and only them, whatever else is staged.
// Returns the new commit's hash, or the reason git gave.
export async function commitFiles(
  root: string,
  files: string[],
  message: string,
): Promise<{ ok: true; commit: string } | { ok: false; reason: string }> {
  const made = await git(root, ["commit", "--only", "--quiet", "-m", message, "--", ...files]);
  if (!made.ok) return { ok: false, reason: made.err || "git commit failed" };

  const head = await git(root, ["rev-parse", "--short", "HEAD"]);

  return { ok: true, commit: head.out.trim() };
}
