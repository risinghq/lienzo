import { signUp, type Person } from "../records/db.ts";
import { api } from "./github.ts";
import { installationsOf } from "./installations.ts";

// Anyone on GitHub can sign in, and each hosted session is paid by the hour, so
// the service is for the people of one GitHub account. The App is installed
// there, and GitHub shows that installation only to people with access to it.
export type MemberEnv = {
  DB: D1Database;

  // The GitHub account. Without it nobody is a member.
  TEAM?: string;
};

export async function accountOf(token: string): Promise<Omit<Person, "isMember"> | undefined> {
  const answer = await api("/user", token);

  return answer.ok ? ((await answer.json()) as { login: string; id: number }) : undefined;
}

// Who `token` signs in, noted with whether they are a member. Undefined when
// GitHub does not answer for the token.
export async function enroll(
  env: MemberEnv,
  token: string,
  now = Date.now(),
): Promise<Person | undefined> {
  const [account, installations] = await Promise.all([accountOf(token), installationsOf(token)]);
  if (!account || !installations) return undefined;

  const team = env.TEAM?.toLowerCase();
  const isMember = installations.some((one) => one.account.login.toLowerCase() === team);
  const person = { login: account.login, id: account.id, isMember };
  await signUp(env.DB, person, now);

  return person;
}

export async function isMember(db: D1Database, login: string): Promise<boolean> {
  const found = await db
    .prepare("SELECT 1 FROM users WHERE login = ? AND member = 1")
    .bind(login)
    .first();

  return found !== null;
}
