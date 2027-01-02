// What a hosted session is doing. It is always in one of these states, and it
// moves only down the list:
//
//   waiting   it has a place, and its container is starting
//   running   its canvas answers at `canvas`
//   failed    its canvas did not start
//   over      it ran, and its container is gone or about to go
//
// The state is not stored: `stateOf` reads it from the row, since a container
// that dies says nothing and only its silence tells.
export type SessionState =
  | { at: "waiting" }
  | { at: "running"; canvas: string }
  | { at: "failed"; reason: string }
  | { at: "over" };

// The columns of a row that the state is read from.
export type Lived = {
  canvas: string | null;
  failure: string | null;
  seen: number | null;
  ended: number | null;
};

// How long a container may say nothing before it counts as gone. Longer than a
// cold start, which reports nothing until the container runs.
export const LAPSE = 5 * 60 * 1000;

// The condition of a query that finds sessions waiting or running. `lapsed` is
// the placeholder bound to `now - LAPSE`.
export const whereOpen = (lapsed: string) => `ended IS NULL AND seen > ${lapsed}`;

export function stateOf({ canvas, failure, seen, ended }: Lived, now: number): SessionState {
  if (failure !== null) return { at: "failed", reason: failure };
  if (ended !== null || (seen ?? 0) <= now - LAPSE) return { at: "over" };

  return canvas === null ? { at: "waiting" } : { at: "running", canvas };
}
