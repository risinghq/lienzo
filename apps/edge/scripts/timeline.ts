// Shows how lienzo did in hosted sessions, from the live database.
//
//   bun run timeline           the last 20 sessions, with what went wrong in each
//   bun run timeline LABEL     every event of one, by its label or its id

export {};

type Session = {
  label: string;
  id: string;
  created: number;
  seen: number | null;
  ended: number | null;
  failure: string | null;
  problems: number;
  reports: number;
  slowest: number | null;
};

type Event = {
  at: number;
  kind: string;
  name: string;
  ms: number | null;
  text: string | null;
};

const SESSIONS = `
  SELECT label, id, created, seen, ended, failure,
    (SELECT count(*) FROM events WHERE session = id AND kind = 'problem') AS problems,
    (SELECT count(*) FROM events WHERE session = id AND kind = 'report') AS reports,
    (SELECT max(ms) FROM events WHERE session = id AND kind = 'shown') AS slowest
  FROM sessions WHERE seen IS NOT NULL`;

async function query<Row>(sql: string): Promise<Row[]> {
  const command = ["bunx", "wrangler", "d1", "execute", "lienzo", "--remote", "--json"];
  const child = Bun.spawn([...command, "--command", sql], { stdout: "pipe", stderr: "inherit" });
  const [text, code] = await Promise.all([new Response(child.stdout).text(), child.exited]);
  if (code !== 0) throw new Error(`the database did not answer: ${text}`);

  return (JSON.parse(text) as [{ results: Row[] }])[0].results;
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const timeOf = (at: number) => new Date(at).toISOString().replace("T", " ").slice(0, 19);

async function listSessions() {
  const sessions = await query<Session>(`${SESSIONS} ORDER BY created DESC LIMIT 20`);

  for (const { label, created, problems, reports, slowest, failure } of sessions) {
    const told = [
      `${problems} problems`,
      `${reports} reports`,
      slowest === null ? "no edit" : `slowest edit ${seconds(slowest)}`,
      ...(failure ? [`failed: ${failure.split("\n")[0]}`] : []),
    ];
    console.log(`${timeOf(created)}  ${label}  ${told.join(", ")}`);
  }
}

async function showSession(asked: string) {
  if (!/^[\w-]+$/.test(asked)) throw new Error("a session is named by its label or its id");

  const [session] = await query<Session>(`${SESSIONS} AND '${asked}' IN (label, id)`);
  if (!session) throw new Error(`no session ${asked}`);

  const events = await query<Event>(
    `SELECT at, kind, name, ms, text FROM events WHERE session = '${session.id}' ORDER BY at, n`,
  );

  console.log(`${timeOf(session.created)}  ${session.label} opened`);
  for (const { at, kind, name, ms, text } of events) {
    console.log([timeOf(at), "", kind.padEnd(8), name, ms === null ? "" : seconds(ms)].join(" "));
    if (text) console.log(text.replace(/^/gm, "    "));
  }
  if (session.failure) console.log(`failed: ${session.failure}`);
  if (session.ended) console.log(`${timeOf(session.ended)}  ended`);
}

const [asked] = process.argv.slice(2);
await (asked ? showSession(asked) : listSessions());
