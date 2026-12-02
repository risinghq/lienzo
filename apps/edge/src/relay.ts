import { decode, encode } from "@risinghq/lienzo/share/frame";

// What a viewer's browser sends that the developer's server must not see: the
// edge's own credentials for the host.
const WITHHELD = new Set(["cookie", "authorization"]);

// A response with no body by status; `Response` refuses a body for these.
const BODILESS = new Set([101, 204, 205, 304]);

const TIMEOUT_MS = 30_000;

// Set by the worker on the developer's own connection and removed from every
// viewer request, so only the worker decides who is the developer.
export const DEVELOPER = "x-lz-developer";

type Waiting = {
  resolve: (response: Response) => void;
  timer: ReturnType<typeof setTimeout>;
};

// Carries each request of a viewer to the developer's socket and the answer
// back. It keeps the requests still waiting and nothing else, so the room that
// holds it may be rebuilt whenever it wakes.
export class Relay {
  #waiting = new Map<number, Waiting>();
  #next = 1;

  constructor(
    // Sends bytes to the developer, or reports false when none is connected.
    private readonly send: (bytes: Uint8Array<ArrayBuffer>) => boolean,
    private readonly timeout = TIMEOUT_MS,
  ) {}

  async request(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const id = this.#next++;
    const body = new Uint8Array(await request.arrayBuffer());
    const headers = [...request.headers].filter(([name]) => !WITHHELD.has(name));

    const answered = new Promise<Response>((resolve) => {
      const timer = setTimeout(() => {
        this.#waiting.delete(id);
        resolve(new Response("the developer's server did not answer", { status: 504 }));
      }, this.timeout);
      this.#waiting.set(id, { resolve, timer });
    });

    const sent = this.send(
      encode({
        head: { id, method: request.method, path: `${url.pathname}${url.search}`, headers },
        body,
      }),
    );
    if (!sent) {
      this.settle(id, new Response("the developer is offline", { status: 502 }));
    }

    return answered;
  }

  // An answer from the developer, matched to its request by id.
  receive(data: ArrayBuffer | Uint8Array): void {
    const { head, body } = decode(data);
    if (!("status" in head)) return;

    const response = new Response(BODILESS.has(head.status) ? null : body, {
      status: head.status,
      headers: head.headers,
    });
    this.settle(head.id, response);
  }

  // The developer left: each request still waiting fails now, not at its timeout.
  abandon(): void {
    for (const id of [...this.#waiting.keys()]) {
      this.settle(id, new Response("the developer went offline", { status: 502 }));
    }
  }

  private settle(id: number, response: Response): void {
    const waiting = this.#waiting.get(id);
    if (!waiting) return;

    clearTimeout(waiting.timer);
    this.#waiting.delete(id);
    waiting.resolve(response);
  }
}
