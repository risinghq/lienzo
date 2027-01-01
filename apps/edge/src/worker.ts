import { Hono, type Context } from "hono";
import { caller, fromHere, owner, page, reader, service, unframed } from "./access.ts";
import { cliConfig, exchange, type AccountEnv } from "./accounts.ts";
import {
  keepBlob,
  keepManifest,
  postCheck,
  postJob,
  showBlob,
  showManifest,
  showReview,
} from "./captures.ts";
import type { EpochHolder } from "./epoch.ts";
import { serveSession, sessionOf } from "./hosts.ts";
import { JOIN, joinOnly, joinPage } from "./join.ts";
import { finishLogin, logout, startLogin } from "./login.ts";
import {
  addRepository,
  newProjectPage,
  notFoundPage,
  projectPage,
  projectsPage,
  removeOwnProject,
  saveSettings,
  saveHosts,
  settingsPage,
} from "./pages.ts";
import { createProject, listProjects, showProject } from "./projects.ts";
import { postEnd, postProposal, postSession, proposeSession } from "./proposals.ts";
import { refuse } from "./refuse.ts";
import { startSample } from "./sample.ts";
import {
  endOwnSession,
  openProject,
  sessionPage,
  startOwnSession,
  stepOfSession,
} from "./session-pages.ts";
import type { SessionHolder } from "./sessions.ts";
import { connectShare, hostLink, revoke, startShare } from "./shares.ts";

export type Env = AccountEnv & {
  CAPTURES: R2Bucket;

  // The built files of apps/site.
  SITE: Fetcher;

  // One JobRunner container per distinct job.
  JOBS: DurableObjectNamespace;

  // One SessionRunner container per authoring session.
  SESSIONS: DurableObjectNamespace<SessionHolder>;

  // One ShareRoom per shared dev server.
  SHARES: DurableObjectNamespace<EpochHolder>;

  // The bearer token of the service itself. A Worker secret, never in the repo.
  TOKEN: string;

  // The host of the API. Any other host that reaches the Worker and is not a
  // session's goes on to its origin.
  UI_HOST?: string;

  // `owner/name@sha`: the public repository "Try the sample" opens. Without it
  // the sample is off.
  SAMPLE?: string;
};

const app = new Hono<{ Bindings: Env }>();

app.use(fromHere, unframed);

// The pages and files of apps/site.
const site = (c: Context<{ Bindings: Env }>) => c.env.SITE.fetch(c.req.raw);
for (const path of ["/", "/canvas", "/agents", "/start", "/assets/*", "/playground/*"]) {
  app.get(path, site);
}

// Signing in, in a browser and from `lienzo login`, which has no token yet.
app.get("/_cloud/login", (c) => startLogin(c.req.raw, c.env, c.req.query("next") ?? null));
app.get("/_cloud/callback", (c) =>
  finishLogin(c.req.raw, c.env, (login, next) => joinOnly(c.env, c.req.raw, login, next)),
);
app.get(JOIN, (c) => joinPage(c.env, c.req.raw));
app.get("/cli", (c) => cliConfig(c.env));
app.post("/cli/token", (c) => exchange(c.req.raw, c.env));

// The pages of a signed-in person.
app.get("/app", page, (c) => projectsPage(c.env, c.var.author, c.req.raw));
app.get("/app/new", page, (c) => newProjectPage(c.env, c.var.author, c.req.raw));
app.post("/app/new", page, (c) => addRepository(c.env, c.var.author, c.req.raw));
app.get("/project/:id", page, (c) =>
  projectPage(c.env, c.var.author, c.req.raw, c.req.param("id")),
);
app.post("/project/:id/open", page, (c) =>
  openProject(c.env, c.var.author, c.req.raw, c.req.param("id")),
);
app.get("/project/:id/settings", page, (c) =>
  settingsPage(c.env, c.var.author, c.req.raw, c.req.param("id")),
);
app.post("/project/:id/settings", page, (c) =>
  saveSettings(c.env, c.var.author, c.req.raw, c.req.param("id")),
);
app.post("/project/:id/network", page, (c) =>
  saveHosts(c.env, c.var.author, c.req.raw, c.req.param("id")),
);
app.post("/project/:id/remove", page, (c) =>
  removeOwnProject(c.env, c.var.author, c.req.raw, c.req.param("id")),
);
app.get("/session/:id", page, (c) =>
  sessionPage(c.env, c.var.author, c.req.raw, c.req.param("id")),
);
app.post("/session/:id/start", page, (c) =>
  startOwnSession(c.env, c.var.author, c.req.param("id")),
);
app.get("/session/:id/step", page, (c) => stepOfSession(c.env, c.var.author, c.req.param("id")));
app.post("/session/:id/end", page, (c) =>
  endOwnSession(c.env, c.var.author, c.req.raw, c.req.param("id")),
);
app.post("/_cloud/logout", (c) => logout(c.req.raw));
app.post("/sample", (c) => startSample(c.env, c.req.raw));

// The projects of a login.
app.get("/projects", owner, (c) => listProjects(c.env, c.var.author));
app.post("/projects", owner, (c) => createProject(c.env, c.var.author, c.req.raw));
app.get("/projects/:id", owner, (c) => showProject(c.env, c.var.author, c.req.param("id")));

// Sessions, and the pull requests that carry an edit out of them.
app.post("/sessions", caller, (c) => postSession(c.env, c.var, c.req.raw));
app.post("/sessions/:id/end", caller, (c) => postEnd(c.env, c.var, c.req.param("id")));
app.post("/sessions/:id/proposal", caller, (c) =>
  proposeSession(c.env, c.var, c.req.raw, c.req.param("id")),
);
app.post("/proposals", caller, (c) => postProposal(c.env, c.var, c.req.raw));

// Shares and links. Each asks for its owner itself, to say how to sign in.
app.post("/shares", (c) => startShare(c.env, c.req.raw));
app.get("/shares/:id/connect", (c) => connectShare(c.env, c.req.raw, c.req.param("id")));
app.post("/hosts/:id/link", (c) => hostLink(c.env, c.req.raw, c.req.param("id")));
app.post("/hosts/:id/revoke", (c) => revoke(c.env, c.req.raw, c.req.param("id")));

// lienzo 0.1.2 and older ask for a share's link here.
app.post("/shares/:id/link", (c) => hostLink(c.env, c.req.raw, c.req.param("id")));

// Captures, and the jobs that take them.
app.get("/blobs/:hash", (c) => showBlob(c.env, c.req.param("hash")));
app.put("/blobs", service, (c) => keepBlob(c.env, c.req.raw));
app.get("/manifests/:sha", service, (c) => showManifest(c.env, c.req.param("sha")));
app.put("/manifests/:sha", service, (c) => keepManifest(c.env, c.req.raw, c.req.param("sha")));
app.get("/review/:base/:head", reader, (c) =>
  showReview(c.env, c.req.param("base"), c.req.param("head")),
);
app.post("/jobs", service, (c) => postJob(c.env, c.req.raw));
app.post("/checks", service, (c) => postCheck(c.env, c.req.raw));

app.notFound((c) => {
  const isBrowser = (c.req.header("accept") ?? "").includes("text/html");

  return isBrowser ? notFoundPage() : refuse(404, "not found");
});

app.onError((error) => {
  console.error(error);

  return refuse(500, "something broke here");
});

// A session's host runs the project's own code, so its requests never reach a
// route above.
export async function handle(request: Request, env: Env): Promise<Response> {
  const session = await sessionOf(env, request);

  return session ? serveSession(request, env, session) : app.fetch(request, env);
}

// The wildcard DNS record points nowhere, so Cloudflare answers one of these for
// a name that no site owns. A tunnel that is down answers 530 instead.
const NO_ORIGIN = [522, 523];

async function passOn(request: Request): Promise<Response> {
  const response = await fetch(request);

  return NO_ORIGIN.includes(response.status) ? refuse(404, "no such site") : response;
}

// The route `*.rising.sh/*` also catches hosts this Worker does not own, since
// a route may only wildcard the start of a hostname. Those go on to their origin.
export default {
  async fetch(request, env) {
    if (!env.UI_HOST || new URL(request.url).hostname === env.UI_HOST) return handle(request, env);

    const session = await sessionOf(env, request);

    return session ? serveSession(request, env, session) : passOn(request);
  },
} satisfies ExportedHandler<Env>;
