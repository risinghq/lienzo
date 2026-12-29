import { ROLE } from "../../../src/protocol.ts";

export type Source = "live" | "snapshot";

// `session` says that a cloud session serves the canvas.
type Role = { role: string; session?: boolean };

async function readRole(): Promise<Role | undefined> {
  try {
    const response = await fetch(ROLE);

    return response.ok ? ((await response.json()) as Role) : undefined;
  } catch {
    return undefined;
  }
}

const held = await readRole();

export const source: Source = held?.role === "viewer" ? "snapshot" : "live";

// The owner sees a session inside its page, which draws Share and Propose over
// the top right corner. Someone with a link opens the canvas alone.
export const inSession = held?.session === true && window.parent !== window;
