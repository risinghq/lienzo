import {
  APP_OWNER,
  installationsOf,
  isAppPublic,
  reposOf,
  type Installation,
  type Repo,
} from "./installations.ts";
import { accountOf } from "./members.ts";

// A GitHub account a person can take repositories from: their own, whether the
// App is installed there or not, and each other one it is installed on.
export type Account = { login: string; id?: number; installation?: Installation };

export type Reach = {
  accounts: Account[];
  chosen: Account;
  repos: Repo[];

  // They asked the owners of an account to install the App there.
  isAsked: boolean;

  // Whether GitHub lets an account other than the App's owner install it.
  isPublic: boolean;

  // They belong to the organization that can make it public.
  isWithOwner: boolean;
};

const isNamed = (login: string) => (account: Account) =>
  account.login.toLowerCase() === login.toLowerCase();

// The account the address names, then the one the App was just installed on,
// then any that has repositories to show.
function choose(accounts: Account[], asked: URLSearchParams): Account {
  const installed = asked.get("installation_id");

  return (
    accounts.find(isNamed(asked.get("account") ?? "")) ??
    accounts.find(({ installation }) => String(installation?.id) === installed) ??
    accounts.find(({ installation }) => installation) ??
    accounts[0]!
  );
}

// What the owner of `token` can reach, by the query of the page that shows it.
// Undefined when GitHub does not answer for the token.
export async function reachOf(token: string, asked: URLSearchParams): Promise<Reach | undefined> {
  const [person, installations, isPublic] = await Promise.all([
    accountOf(token),
    installationsOf(token),
    isAppPublic(),
  ]);
  if (!person || !installations) return undefined;

  const installed = installations.map((one) => ({ login: one.account.login, installation: one }));
  const isOwn = isNamed(person.login);
  const own = { login: person.login, id: person.id, ...installed.find(isOwn) };
  const accounts = [own, ...installed.filter((account) => !isOwn(account))];

  const chosen = choose(accounts, asked);
  const repos = chosen.installation ? await reposOf(chosen.installation.id, token) : [];

  return {
    accounts,
    chosen,
    repos,
    isAsked: asked.get("setup_action") === "request",
    isPublic,
    isWithOwner: accounts.some(isNamed(APP_OWNER)),
  };
}
