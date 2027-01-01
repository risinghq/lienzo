import { Container, type StopParams } from "@cloudflare/containers";
import { BASE, SEEN } from "@risinghq/lienzo/protocol";
import { MIRROR_PATH } from "@risinghq/lienzo/mirror/transport";
import { parseConfig } from "@risinghq/lienzo/config";
import { CONTROL, SESSION_ID, START } from "./control.ts";
import { networkOf, saveFrames } from "./db.ts";
import { ended } from "./ended.ts";
import { raise, refusal } from "./epoch.ts";
import { dropOldEvents, eventsIn, saveEvents } from "./events.ts";
import { recordEnd, report, type Reported } from "./hours.ts";
import { openUntil } from "./streams.ts";

// Where the container finds Cloudflare's CA: egress to the registry is
// filtered by host, which needs HTTPS intercepted. Node, git and Bun each trust
// a different store, so each is pointed at one bundle.
const trusting = (command: string) =>
  [
    "cat /etc/ssl/certs/ca-certificates.crt /etc/cloudflare/certs/cloudflare-containers-ca.crt > /tmp/ca.pem",
    "export SSL_CERT_FILE=/tmp/ca.pem GIT_SSL_CAINFO=/tmp/ca.pem NODE_EXTRA_CA_CERTS=/tmp/ca.pem",
    `exec ${command}`,
  ].join(" && ");

const HOSTS = ["github.com", "codeload.github.com", "registry.npmjs.org", "registry.yarnpkg.com"];

// A session also runs the project's server, which may read files a repository
// publishes. This host only answers reads.
const SESSION_HOSTS = [...HOSTS, "raw.githubusercontent.com"];

// One container per job. It builds untrusted code, so it holds no secret, has
// no network but the package registry and the repository host, and sleeps soon.
export class JobRunner extends Container {
  defaultPort = 8080;
  sleepAfter = "10m";
  enableInternet = false;
  interceptHttps = true;
  allowedHosts = HOSTS;
  entrypoint = ["sh", "-c", trusting("lienzo job-server --root /store")];

  // A cold start pulls a large image, longer than the default wait for the port.
  override async fetch(request: Request): Promise<Response> {
    await this.startAndWaitForPorts({
      ports: this.defaultPort,
      cancellationOptions: { instanceGetTimeoutMS: 180_000, portReadyTimeoutMS: 180_000 },
    });

    return super.fetch(request);
  }
}

export const SESSION_IDLE_SECONDS = 30 * 60;
const IDLE_CHECK_SECONDS = 60;
const CONTROL_WAIT_MS = 3000;

// The number of the newest event of the session that is saved.
const LAST_EVENT = "last-event";

// A request held open for its whole life: the canvas's event stream, the
// mirror's socket, the dev server's hot-reload socket.
const isStream = (request: Request) =>
  request.headers.get("upgrade") !== null ||
  (request.headers.get("accept") ?? "").includes("text/event-stream");

// A request someone made: a page or frame loading, a canvas or agent command.
// The rest come on their own from an open tab: the project's own polling,
// assets, the dev client's liveness ping, and the problems a page tells of.
const isUse = (request: Request) => {
  if (isStream(request)) return false;
  if (request.headers.get("sec-fetch-mode") === "navigate") return true;

  const { pathname } = new URL(request.url);
  if (pathname === SEEN) return false;

  return pathname.startsWith(BASE) || pathname.startsWith(CONTROL);
};

// One container per authoring session, under the same limits as a job, but for
// the hosts it may reach: these and the ones the project's owner approved.
//
// The library never lets a container sleep while a request is in flight, and
// an open canvas tab always holds streams, so `sleepAfter` alone kept a 6 GiB
// container running overnight. A session is idle when no use has come in for
// SESSION_IDLE_SECONDS. Only START starts a container (see ended.ts), and
// hours.ts says how long one may run.
export class SessionRunner extends Container<{ DB: D1Database }> {
  defaultPort = 8080;
  sleepAfter = SESSION_IDLE_SECONDS;
  enableInternet = false;
  interceptHttps = true;
  allowedHosts = SESSION_HOSTS;
  entrypoint = ["sh", "-c", trusting("lienzo session --work /work")];
  lastUse = Date.now();
  // Why lienzo ends the session. Empty when the container stops on its own, as
  // in a deploy or a crash.
  private ending?: "closed" | "idle" | "out of time";
  // Aborts when the links issued so far are revoked.
  private links = new AbortController();
  // A close collects the control server's state once, however it was asked
  // for: an alarm, the owner, or both at once. Signals may be repeated while a
  // container is slow to stop.
  private closing?: Promise<void>;
  private collecting?: Promise<void>;
  private stopping?: Promise<void>;

  override async onStart(): Promise<void> {
    await this.schedule(IDLE_CHECK_SECONDS, "stopWhenIdle");
  }

  async stopWhenIdle(): Promise<void> {
    if (!this.ctx.container?.running) return;

    if (!this.closing) {
      const isIdle = Date.now() - this.lastUse >= SESSION_IDLE_SECONDS * 1000;
      const reported = await this.reportHours();
      if (!this.closing) {
        if (isIdle || reported !== "run") {
          this.ending ??= isIdle ? "idle" : reported === "expired" ? "out of time" : "closed";
        } else {
          await this.collect();
        }
      }
    }

    if (this.ending) await this.close();

    // A container that is slow to stop is asked again.
    await this.schedule(IDLE_CHECK_SECONDS, "stopWhenIdle");
  }

  // Shares concurrent collections. The control server answers one as well as
  // two, but a second collection after the stop signal can find its port gone.
  private async collect(): Promise<void> {
    this.collecting ??= Promise.all([this.keepFrames(), this.keepEvents()])
      .then(() => undefined)
      .finally(() => {
        this.collecting = undefined;
      });
    await this.collecting;
  }

  // Shares concurrent signals, but lets the next alarm signal again while the
  // container is still running.
  private async signalStop(): Promise<void> {
    this.stopping ??= this.stop().finally(() => {
      this.stopping = undefined;
    });
    await this.stopping;
  }

  private async close(): Promise<void> {
    this.closing ??= this.ctx.container?.running ? this.collect() : Promise.resolve();
    await this.closing;
    await this.signalStop();
  }

  // Answers how the session may go on. The registry being away is no reason to
  // end someone's session: the next report covers the minutes this one missed.
  private async reportHours(): Promise<Reported> {
    const id = await this.ctx.storage.get<string>(SESSION_ID);
    if (id === undefined) return "run";

    try {
      return await report(this.env.DB, id, Date.now());
    } catch (error) {
      console.error("the session's hours were not recorded", error);

      return "run";
    }
  }

  override async onStop({ exitCode, reason }: StopParams): Promise<void> {
    const id = await this.ctx.storage.get<string>(SESSION_ID);
    const at = Date.now();

    if (id !== undefined) {
      await recordEnd(this.env.DB, id, at);
      const name = this.ending ?? "container stopped";
      const text = `${reason}, code ${exitCode}`;
      await saveEvents(this.env.DB, id, [{ at, n: 0, kind: "end", name, text }]);
    }
    await dropOldEvents(this.env.DB, at);
  }

  async end(): Promise<void> {
    this.ending ??= "closed";
    await this.close();
  }

  private askControl(path: string): Promise<Response> {
    const asked = new Request(`http://session${path}`, {
      signal: AbortSignal.timeout(CONTROL_WAIT_MS),
    });

    return this.containerFetch(asked, 8081);
  }

  // Saves how lienzo did since the last time, since the container forgets it.
  private async keepEvents(): Promise<void> {
    const { storage } = this.ctx;

    try {
      const id = await storage.get<string>(SESSION_ID);
      if (id === undefined) return;
      const after = (await storage.get<number>(LAST_EVENT)) ?? 0;
      const answer = await this.askControl(`/trace?after=${after}`);
      if (!answer.ok) return;

      const { events, last } = eventsIn(await answer.json(), Date.now());
      await saveEvents(this.env.DB, id, events);
      if (last > after) await storage.put(LAST_EVENT, last);
    } catch (error) {
      console.error("the session's events were not saved", error);
    }
  }

  // Saves the frames the canvas holds in the project it was opened from, since
  // the container's disk goes with it. A repository that commits its
  // lienzo.json keeps its own, and the control server then answers none.
  private async keepFrames(): Promise<void> {
    try {
      const id = await this.ctx.storage.get<string>(SESSION_ID);
      if (id === undefined) return;
      const answer = await this.askControl("/settings");
      if (!answer.ok) return;

      const { settings } = (await answer.json()) as { settings: unknown };
      if (settings === null) return;

      // The container runs the project's code, so what it says is checked.
      const { frames } = parseConfig(JSON.stringify(settings));
      await saveFrames(this.env.DB, id, frames);
    } catch (error) {
      console.error("the session's frames were not saved", error);
    }
  }

  // A stream already open would go on telling its reader about the project
  // after the link it was opened with stopped working.
  async raiseEpoch(epoch: number): Promise<void> {
    await raise(this.ctx.storage, epoch);
    this.links.abort();
    this.links = new AbortController();
  }

  override async fetch(request: Request): Promise<Response> {
    const refused = await refusal(this.ctx.storage, request);
    if (refused) return refused;

    // Read before the container answers, so a revoke meanwhile still counts.
    const { signal } = this.links;

    return openUntil(signal, await this.forward(request));
  }

  // Runs before the container does, so the install can reach the hosts too.
  private async openNetwork(id: string): Promise<void> {
    await this.ctx.storage.put(SESSION_ID, id);
    await this.setAllowedHosts([...SESSION_HOSTS, ...(await networkOf(this.env.DB, id))]);
  }

  private async forward(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (!this.ctx.container?.running) {
      if (url.pathname !== START) return ended();
      await this.openNetwork(request.headers.get(SESSION_ID)!);
    }
    if (isUse(request)) this.lastUse = Date.now();

    await this.startAndWaitForPorts({
      ports: 8081,
      cancellationOptions: { instanceGetTimeoutMS: 180_000, portReadyTimeoutMS: 180_000 },
    });
    if (url.pathname === MIRROR_PATH) return this.containerFetch(request, 8081);
    if (!url.pathname.startsWith(CONTROL)) return this.containerFetch(request, 8080);

    url.pathname = url.pathname.slice(CONTROL.length);

    return this.containerFetch(new Request(url, request), 8081);
  }
}
