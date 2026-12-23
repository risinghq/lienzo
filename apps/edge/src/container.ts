import { Container } from "@cloudflare/containers";
import { BASE } from "@risinghq/lienzo/protocol";
import { MIRROR_PATH } from "@risinghq/lienzo/mirror/transport";
import { CONTROL } from "./control.ts";
import { raise, refusal } from "./epoch.ts";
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

// A request held open for its whole life: the canvas's event stream, the
// mirror's socket, the dev server's hot-reload socket.
const isStream = (request: Request) =>
  request.headers.get("upgrade") !== null ||
  (request.headers.get("accept") ?? "").includes("text/event-stream");

// A request someone made: a page or frame loading, a canvas or agent command.
// The rest come on their own from an open tab: the project's own polling,
// assets, and the dev client's liveness ping.
export const isUse = (request: Request) => {
  if (isStream(request)) return false;
  if (request.headers.get("sec-fetch-mode") === "navigate") return true;

  const { pathname } = new URL(request.url);

  return pathname.startsWith(BASE) || pathname.startsWith(CONTROL);
};

// One container per authoring session, under the same limits as a job.
//
// The library never lets a container sleep while a request is in flight, and
// an open canvas tab always holds streams, so `sleepAfter` alone kept a 6 GiB
// container running overnight. A session is idle when no use has come in for
// SESSION_IDLE_SECONDS. Only a use wakes a stopped container, or a tab's
// reconnecting socket or ping would restart it at once.
export class SessionRunner extends Container {
  defaultPort = 8080;
  sleepAfter = SESSION_IDLE_SECONDS;
  enableInternet = false;
  interceptHttps = true;
  allowedHosts = HOSTS;
  entrypoint = ["sh", "-c", trusting("lienzo session --work /work")];
  lastUse = Date.now();
  // Aborts when the links issued so far are revoked.
  private links = new AbortController();

  override async onStart(): Promise<void> {
    await this.schedule(IDLE_CHECK_SECONDS, "stopWhenIdle");
  }

  async stopWhenIdle(): Promise<void> {
    if (!this.ctx.container?.running) return;
    if (Date.now() - this.lastUse >= SESSION_IDLE_SECONDS * 1000) return this.stop();

    await this.schedule(IDLE_CHECK_SECONDS, "stopWhenIdle");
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

  private async forward(request: Request): Promise<Response> {
    if (isUse(request)) {
      this.lastUse = Date.now();
    } else if (!this.ctx.container?.running) {
      return new Response("the session is asleep: reload the page", { status: 503 });
    }

    await this.startAndWaitForPorts({
      ports: 8081,
      cancellationOptions: { instanceGetTimeoutMS: 180_000, portReadyTimeoutMS: 180_000 },
    });
    const url = new URL(request.url);
    if (url.pathname === MIRROR_PATH) return this.containerFetch(request, 8081);
    if (!url.pathname.startsWith(CONTROL)) return this.containerFetch(request, 8080);

    url.pathname = url.pathname.slice(CONTROL.length);

    return this.containerFetch(new Request(url, request), 8081);
  }
}
