import { Container, type StopParams } from "@cloudflare/containers";
import { BASE, SEEN } from "@risinghq/lienzo/protocol";
import { MIRROR_PATH } from "@risinghq/lienzo/mirror/transport";
import { COLD_START, HOSTS, trusting } from "./container-network.ts";
import { CONTROL, SESSION_ID, START } from "./control.ts";
import { networkOf } from "./db.ts";
import { ended } from "./ended.ts";
import { raise, refusal } from "./epoch.ts";
import { dropOldEvents, saveEvents } from "./events.ts";
import { recordEnd, report, type Reported } from "./hours.ts";
import { keepAll, settleDraft, type Keeper } from "./keep.ts";
import { openUntil } from "./streams.ts";

// A session also runs the project's server, which may read files a repository
// publishes. This host only answers reads.
const SESSION_HOSTS = [...HOSTS, "raw.githubusercontent.com"];

// A container costs the same idle as in use, and what a session changed is kept
// (drafts.ts), so an idle one ends soon.
export const SESSION_IDLE_SECONDS = 10 * 60;
const IDLE_CHECK_SECONDS = 60;
const CONTROL_WAIT_MS = 3000;

// The ports of the project's dev server and of the session's control server.
const SITE_PORT = 8080;
const CONTROL_PORT = 8081;

// Why lienzo ends a session.
type Ending = "closed" | "idle" | "out of time";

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
export class SessionRunner extends Container<{ DB: D1Database; CAPTURES: R2Bucket }> {
  defaultPort = SITE_PORT;
  sleepAfter = SESSION_IDLE_SECONDS;
  enableInternet = false;
  interceptHttps = true;
  allowedHosts = SESSION_HOSTS;
  entrypoint = trusting("lienzo session --work /work");
  lastUse = Date.now();

  // Aborts when the links issued so far are revoked.
  private links = new AbortController();

  // The save of what the container holds that is under way, if one is.
  private keeping?: Promise<void>;

  // Set once, when lienzo decides to end the session: why, and the last save.
  // Empty while it runs, and when the container stops on its own, as in a deploy
  // or a crash.
  private ending?: { why: Ending; kept: Promise<void> };

  override async onStart(): Promise<void> {
    await this.schedule(IDLE_CHECK_SECONDS, "stopWhenIdle");
  }

  async stopWhenIdle(): Promise<void> {
    if (!this.ctx.container?.running) return;

    const due = await this.dueEnd();
    const why = this.ending?.why ?? due;
    await (why ? this.finish(why) : this.keep());

    // A container that is slow to stop is asked again.
    await this.schedule(IDLE_CHECK_SECONDS, "stopWhenIdle");
  }

  // Ends the session, for whoever asks: the idle check, the owner, or both at
  // once. The first one gives the reason. What the container holds is saved once
  // and before the signal, since after it the control server is gone.
  private async finish(why: Ending): Promise<void> {
    if (!this.ctx.container?.running) return;

    this.ending ??= { why, kept: this.lastKeep() };
    await this.ending.kept;
    if (this.ctx.container.running) await this.stop();
  }

  private get keeper(): Keeper {
    return {
      db: this.env.DB,
      bucket: this.env.CAPTURES,
      storage: this.ctx.storage,
      ask: (path) => this.askControl(path),
    };
  }

  // Saves what the container holds. Two callers at once share one save.
  private keep(): Promise<void> {
    this.keeping ??= keepAll(this.keeper).finally(() => {
      this.keeping = undefined;
    });

    return this.keeping;
  }

  // A save under way may have read the files before the last edit.
  private async lastKeep(): Promise<void> {
    await this.keeping;
    await this.keep();
  }

  // Reports the minutes the session ran, and answers why it should end now, if
  // it should.
  private async dueEnd(): Promise<Ending | undefined> {
    const isIdle = Date.now() - this.lastUse >= SESSION_IDLE_SECONDS * 1000;
    const reported = await this.reportHours();
    if (isIdle) return "idle";
    if (reported === "run") return undefined;

    return reported === "expired" ? "out of time" : "closed";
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
      const name = this.ending?.why ?? "container stopped";
      const text = `${reason}, code ${exitCode}`;
      await saveEvents(this.env.DB, id, [{ at, n: 0, kind: "end", name, text }]);
    }
    await dropOldEvents(this.env.DB, at);
  }

  end(): Promise<void> {
    return this.finish("closed");
  }

  // The changes of `digest` went into a pull request. A save under way would
  // keep them as a draft again, so it goes first.
  async settle(digest: string): Promise<void> {
    await this.keeping;
    await settleDraft(this.keeper, digest);
  }

  private askControl(path: string): Promise<Response> {
    const asked = new Request(`http://session${path}`, {
      signal: AbortSignal.timeout(CONTROL_WAIT_MS),
    });

    return this.containerFetch(asked, CONTROL_PORT);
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

    await this.startAndWaitForPorts({ ports: CONTROL_PORT, cancellationOptions: COLD_START });
    if (url.pathname === MIRROR_PATH) return this.containerFetch(request, CONTROL_PORT);
    if (!url.pathname.startsWith(CONTROL)) return this.containerFetch(request, SITE_PORT);

    url.pathname = url.pathname.slice(CONTROL.length);

    return this.containerFetch(new Request(url, request), CONTROL_PORT);
  }
}
