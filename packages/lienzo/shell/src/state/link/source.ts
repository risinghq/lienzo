import { request } from "../../server.ts";

export type Source = "live" | "snapshot";

// What the canvas may do. The edge answers it on a hosted canvas, where a
// caller may be a viewer; a dev server answers that everyone edits. `session`
// says that a cloud session serves the canvas. `login` is the GitHub login of the
// person here, and `signIn` where someone without one gives it. `name` is what a
// developer's own git calls them.
type Role = { role: string; session?: boolean; login?: string; signIn?: string; name?: string };

async function readRole(): Promise<Role | undefined> {
  try {
    const response = await request("role");

    return response.ok ? ((await response.json()) as Role) : undefined;
  } catch {
    return undefined;
  }
}

const held = await readRole();

export const source: Source = held?.role === "viewer" ? "snapshot" : "live";

export const login = held?.login;
export const signIn = held?.signIn;
export const gitName = held?.name;

export const isHosted = held?.session === true;

// The owner sees a session inside its page, which draws Share and Propose over
// the top right corner. Someone with a link opens the canvas alone.
export const inSession = isHosted && window.parent !== window;
