import { Container } from "@cloudflare/containers";
import { CONTROL } from "./control.ts";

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
export const isStream = (request: Request) =>
  request.headers.get("upgrade") !== null ||
  (request.headers.get("accept") ?? "").includes("text/event-stream");

// One container per authoring session, under the same limits as a job.
//
// The library never lets a container sleep while a request is in flight, and
// an open canvas tab always holds streams, so `sleepAfter` alone kept a 6 GiB
// container running overnight. A session is idle when no request other than a
// stream has come in for SESSION_IDLE_SECONDS. A stream never wakes a stopped
// container either, or a tab's reconnecting socket would restart it at once.
export class SessionRunner extends Container {
  defaultPort = 8080;
  sleepAfter = SESSION_IDLE_SECONDS;
  enableInternet = false;
  interceptHttps = true;
  allowedHosts = HOSTS;
  entrypoint = ["sh", "-c", trusting("lienzo session --work /work")];
  lastUse = Date.now();

  override async onStart(): Promise<void> {
    await this.schedule(IDLE_CHECK_SECONDS, "stopWhenIdle");
  }

  async stopWhenIdle(): Promise<void> {
    if (!this.ctx.container?.running) return;
    if (Date.now() - this.lastUse >= SESSION_IDLE_SECONDS * 1000) return this.stop();

    await this.schedule(IDLE_CHECK_SECONDS, "stopWhenIdle");
  }

  override async fetch(request: Request): Promise<Response> {
    if (isStream(request)) {
      if (!this.ctx.container?.running) {
        return new Response("the session is asleep: reload the page", { status: 503 });
      }
    } else {
      this.lastUse = Date.now();
    }

    await this.startAndWaitForPorts({
      ports: 8081,
      cancellationOptions: { instanceGetTimeoutMS: 180_000, portReadyTimeoutMS: 180_000 },
    });
    const url = new URL(request.url);
    if (!url.pathname.startsWith(CONTROL)) return this.containerFetch(request, 8080);

    url.pathname = url.pathname.slice(CONTROL.length);

    return this.containerFetch(new Request(url, request), 8081);
  }
}
