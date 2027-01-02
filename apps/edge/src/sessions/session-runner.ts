import { Container, type StopParams } from "@cloudflare/containers";
import { BASE, SEEN } from "@risinghq/lienzo/protocol";
import { MIRROR_PATH } from "@risinghq/lienzo/mirror/transport";
import { COLD_START, HOSTS, trusting } from "../lib/container-network.ts";
import { CONTROL, SESSION_ID, START } from "./control.ts";
import { networkOf } from "../records/db.ts";
import { ended } from "./ended.ts";
import { raise, refusal } from "../lib/epoch.ts";
import { dropOldEvents, saveEvents } from "../records/events.ts";
import { recordEnd, report, type Reported } from "../records/hours.ts";
import { keepAll, settleDraft, type Keeper } from "./keep.ts";
import { openUntil } from "../lib/streams.ts";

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

// Cloudflare can replace a session's object while its container runs, as after a
// deploy, so what the next object must know is in its storage: the Ending, once
// there is one, and when the session was last used.
const ENDING = "ending";
const LAST_USE = "last-use";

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

  // The last use this object saw. Each check saves it, and not each request,
  // whose answer would wait for the write.
  private lastUse?: number;

  // Aborts when the links issued so far are revoked.
  private links = new AbortController();

  // The save of what the container holds that is under way, if one is.
  private keeping?: Promise<void>;

  // What goes before the container's stop, once lienzo decides on it: noting why,
  // and the last save.
  private ending?: Promise<void>;

  override async onStart(): Promise<void> {
    await this.schedule(IDLE_CHECK_SECONDS, "stopWhenIdle");
  }

  async stopWhenIdle(): Promise<void> {
    if (!this.ctx.container?.running) return;

    const due = await this.dueEnd();
    const why = (await this.decided()) ?? due;
    await (why ? this.finish(why) : this.keep());

    // A container that is slow to stop is asked again.
    await this.schedule(IDLE_CHECK_SECONDS, "stopWhenIdle");
  }

  // Ends the session, for whoever asks: the idle check, the owner, or both at
  // once. The first one gives the reason. What the container holds is saved once
  // and before the signal, since after it the control server is gone.
  private async finish(why: Ending): Promise<void> {
    if (!this.ctx.container?.running) return;

    this.ending ??= this.prepareEnd(why);
    await this.ending;
    if (this.ctx.container.running) await this.stop();
  }

  private async prepareEnd(why: Ending): Promise<void> {
    if ((await this.decided()) === undefined) await this.ctx.storage.put(ENDING, why);
    await this.lastKeep();
  }

  // Why lienzo decided to end the session. Undefined while it runs, and when the
  // container stops on its own, as in a crash.
  private decided(): Promise<Ending | undefined> {
    return this.ctx.storage.get<Ending>(ENDING);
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
    const isIdle = Date.now() - (await this.keepLastUse()) >= SESSION_IDLE_SECONDS * 1000;
    const reported = await this.reportHours();
    if (isIdle) return "idle";
    if (reported === "run") return undefined;

    return reported === "expired" ? "out of time" : "closed";
  }

  // Saves when the session was last used, and answers it. An object that saw no
  // use yet goes by what the one before it saved.
  private async keepLastUse(): Promise<number> {
    const saved = await this.ctx.storage.get<number>(LAST_USE);
    this.lastUse ??= saved ?? Date.now();
    if (this.lastUse !== saved) await this.ctx.storage.put(LAST_USE, this.lastUse);

    return this.lastUse;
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
      const name = (await this.decided()) ?? "container stopped";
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
