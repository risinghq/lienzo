import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";

// Where lienzo keeps what it knows of a project between runs. It sits outside
// the project, so none of it shows in the project's git status.
export function stateFolder(root: string): string {
  const state = process.env.XDG_STATE_HOME ?? path.join(os.homedir(), ".local", "state");
  const id = createHash("sha256").update(root).digest("hex").slice(0, 12);

  return path.join(state, "lienzo", `${path.basename(root)}-${id}`);
}
