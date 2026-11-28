import type { Server } from "bun";
import { CONFIG, parseConfig } from "lienzo/config";
import type { GitHub, Token, User } from "./github.ts";
import { envPage, homePage, loginPage } from "./pages.ts";
import { proxy, tunnel, type Tunnel } from "./proxy.ts";
import type { Sessions, Spec } from "./sessions.ts";
import type { Vault } from "./vault.ts";

// The cloud's paths. Every other path belongs to the session the
// `lienzo_open` cookie names, so the project's pages keep their own URLs.
const BASE = "/_cloud/";
const LOGIN_MS = 10 * 60 * 1000;
// A repository-relative folder, with no `.` or `..` segment.
const FOLDER = /^(?!.*(?:^|\/)\.{1,2}(?:\/|$))[\w.-]+(?:\/[\w.-]+)*$/;

type Signed = { user: User; token: Token };

export type Cloud = {
  fetch(request: Request, server: Server<Tunnel>): Promise<Response | undefined>;
  websocket: typeof tunnel;
};

function cookiesOf(request: Request): Map<string, string> {
  const pairs = (request.headers.get("cookie") ?? "").split(";").map((part) => {
    const at = part.indexOf("=");
    return [part.slice(0, at).trim(), part.slice(at + 1).trim()] as const;
  });

  return new Map(pairs.filter(([name]) => name));
}

function redirect(to: string, cookies: string[] = []): Response {
  const headers = new Headers({ location: to });
  for (const cookie of cookies) headers.append("set-cookie", cookie);

  return new Response(null, { status: 303, headers });
}

async function challengeOf(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));

  return Buffer.from(digest).toString("base64url");
}

function token(): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
}

// The cloud's request handler. `origin` is its public URL; a POST from any
// other origin is refused. `vault` holds the env values each project's
// lienzo.json asks for.
export function cloud(origin: string, github: GitHub, sessions: Sessions, vault: Vault): Cloud {
  const signed = new Map<string, Signed>();
  const logins = new Map<string, { verifier: string; expires: number }>();
  const secure = new URL(origin).protocol === "https:" ? "; Secure" : "";
  const cookie = (name: string, value: string, seconds: number) =>
    `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure}`;

  function signedIn(request: Request): Signed | undefined {
    const id = cookiesOf(request).get("lienzo_user");
    const found = id === undefined ? undefined : signed.get(id);
    if (found && found.token.expires > Date.now()) return found;
    if (id !== undefined) signed.delete(id);

    return undefined;
  }

  async function login(): Promise<Response> {
    const now = Date.now();
    for (const [key, pending] of logins) if (pending.expires < now) logins.delete(key);
    for (const [key, held] of signed) if (held.token.expires < now) signed.delete(key);

    const state = token();
    const verifier = token();
    logins.set(state, { verifier, expires: Date.now() + LOGIN_MS });

    return redirect(github.authorizeUrl(state, await challengeOf(verifier)));
  }

  async function callback(url: URL): Promise<Response> {
    const state = url.searchParams.get("state") ?? "";
    const pending = logins.get(state);
    logins.delete(state);
    const code = url.searchParams.get("code");
    if (!pending || pending.expires < Date.now() || !code) {
      return new Response("the login expired or did not start here; sign in again", {
        status: 400,
      });
    }

    const got = await github.exchange(code, pending.verifier);
    const user = await github.user(got.value);
    const id = token();
    signed.set(id, { user, token: got });
    const seconds = Math.floor((got.expires - Date.now()) / 1000);

    return redirect(BASE, [cookie("lienzo_user", id, seconds)]);
  }

  async function home(me: Signed, problem?: string): Promise<Response> {
    const repos = await github.repos(me.token.value);
    const shown = homePage(me.user, repos, sessions.of(me.user.id), problem);

    return problem ? new Response(shown.body, { status: 400, headers: shown.headers }) : shown;
  }

  // Why the form cannot start a session, or the session's spec.
  async function specOf(me: Signed, form: FormData) {
    const repo = String(form.get("repo") ?? "");
    const folder = String(form.get("folder") ?? "")
      .trim()
      .replace(/^\/+|\/+$/g, "");
    const found = (await github.repos(me.token.value)).find((listed) => listed.name === repo);
    if (!found) return { problem: `no puedes escribir en ${repo}, o la app no está instalada ahí` };
    const branch = String(form.get("branch") ?? "").trim() || found.defaultBranch;
    if (!(await github.hasBranch(me.token.value, repo, branch))) {
      return { problem: `${repo} no tiene la rama ${branch}` };
    }
    if (folder && !FOLDER.test(folder)) return { problem: `la carpeta ${folder} no es válida` };

    return { spec: { repo, branch, folder, user: me.user, token: me.token.value, env: {} } };
  }

  // The env the project's lienzo.json asks for at the branch, past the names
  // the driver sets itself, or why the file cannot say.
  async function envOf(spec: Spec) {
    const file = spec.folder ? `${spec.folder}/${CONFIG}` : CONFIG;
    try {
      const text = await github.file(spec.token, spec.repo, spec.branch, file);
      const { env } = parseConfig(text ?? "{}");
      for (const name of sessions.provides) delete env[name];

      return { env };
    } catch (error) {
      return { problem: `${spec.repo} no se puede abrir: ${(error as Error).message}` };
    }
  }

  // Stores the values the env page sent, then starts the session once every
  // value the project asks for is stored. The page comes back while one is
  // missing, or when the user asked to change them. It marks its own form
  // with `asked`.
  async function start(me: Signed, request: Request): Promise<Response> {
    const form = await request.formData();
    const found = await specOf(me, form);
    if ("problem" in found) return home(me, found.problem);
    const { spec } = found;
    const asked = await envOf(spec);
    if ("problem" in asked) return home(me, asked.problem);

    const names = Object.keys(asked.env);
    const scope = `${spec.repo}:${spec.folder}`;
    const sent = names.flatMap((name) => {
      const value = String(form.get(`env.${name}`) ?? "");
      return value ? [[name, value] as const] : [];
    });
    if (sent.length > 0) await vault.set(scope, Object.fromEntries(sent));

    const stored = vault.get(scope);
    const missing = names.filter((name) => !stored[name]);
    const answered = form.has("asked");
    if (missing.length > 0 || (form.has("change") && !answered)) {
      const problem =
        answered && missing.length > 0 ? `faltan valores: ${missing.join(", ")}` : undefined;
      const shown = envPage(spec, asked.env, new Set(Object.keys(stored)), problem);

      return problem ? new Response(shown.body, { status: 400, headers: shown.headers }) : shown;
    }

    try {
      const env = Object.fromEntries(names.map((name) => [name, stored[name]!]));
      sessions.start({ ...spec, env }, me.token.expires);
    } catch (error) {
      return home(me, (error as Error).message);
    }

    return redirect(BASE);
  }

  async function own(me: Signed, request: Request, url: URL): Promise<Response> {
    const path = url.pathname.slice(BASE.length);
    const post = request.method === "POST";
    if (post && request.headers.get("origin") !== origin) {
      return new Response("a form from another site", { status: 403 });
    }

    if (path === "" && !post) return home(me);
    if (path === "sessions" && post) return start(me, request);

    const opened = /^open\/([\w-]+)$/.exec(path);
    if (opened && !post) {
      const session = sessions.get(opened[1]!, me.user.id);
      if (session?.state !== "ready") return redirect(BASE);
      return redirect("/__lienzo/", [cookie("lienzo_open", session.id, 8 * 60 * 60)]);
    }

    const stopped = /^sessions\/([\w-]+)\/stop$/.exec(path);
    if (stopped && post) {
      if (sessions.get(stopped[1]!, me.user.id)) await sessions.stop(stopped[1]!);
      return redirect(BASE);
    }

    return new Response("not found", { status: 404 });
  }

  return {
    async fetch(request, server) {
      const url = new URL(request.url);
      if (url.pathname === "/_cloud") return redirect(BASE);
      if (url.pathname === `${BASE}callback`) return callback(url);
      if (url.pathname === `${BASE}login`) return login();

      const ours = url.pathname.startsWith(BASE);
      const me = signedIn(request);
      if (url.pathname === `${BASE}logout`) {
        const id = cookiesOf(request).get("lienzo_user");
        if (id) signed.delete(id);
        return redirect(BASE, [cookie("lienzo_user", "", 0), cookie("lienzo_open", "", 0)]);
      }
      if (!me) return ours && url.pathname === BASE ? loginPage() : redirect(BASE);
      if (ours) return own(me, request, url);

      const open = sessions.get(cookiesOf(request).get("lienzo_open") ?? "", me.user.id);
      if (!open?.sandbox) return redirect(BASE);

      return proxy(request, server, open.sandbox.target);
    },
    websocket: tunnel,
  };
}
