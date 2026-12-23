import { EMPTY, encode, type Frame, type ResponseHead } from "@risinghq/lienzo/share/frame";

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
// back. It keeps the requests still waiting and the bodies still open. An open
// response keeps the room that holds it awake, so neither is lost to its sleep.
export class Relay {
  #waiting = new Map<number, Waiting>();
  #bodies = new Map<number, ReadableStreamDefaultController<Uint8Array>>();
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

  // An answer from the developer, or a part of one, matched to its request by id.
  receive({ head, body }: Frame): void {
    if ("status" in head) this.answer(head, body);
    else if ("part" in head && head.part === "chunk") this.extend(head.id, body);
    else if ("part" in head) this.finish(head.id);
  }

  private answer(head: ResponseHead, body: Uint8Array<ArrayBuffer>): void {
    if (!this.#waiting.has(head.id)) {
      if (head.open) this.cancel(head.id);

      return;
    }

    const content = head.open ? this.stream(head.id) : body;
    const response = new Response(BODILESS.has(head.status) ? null : content, {
      status: head.status,
      headers: head.headers,
    });
    this.settle(head.id, response);
  }

  private stream(id: number): ReadableStream<Uint8Array> {
    return new ReadableStream<Uint8Array>({
      start: (body) => {
        this.#bodies.set(id, body);
      },
      cancel: () => this.cancel(id),
    });
  }

  private extend(id: number, chunk: Uint8Array): void {
    const body = this.#bodies.get(id);
    if (body) body.enqueue(chunk);
    else this.cancel(id);
  }

  private finish(id: number): void {
    this.#bodies.get(id)?.close();
    this.#bodies.delete(id);
  }

  private cancel(id: number): void {
    this.#bodies.delete(id);
    this.send(encode({ head: { id, part: "cancel" }, body: EMPTY }));
  }

  // The developer left: each request still waiting fails now, not at its
  // timeout, and each open body ends.
  abandon(): void {
    for (const id of [...this.#waiting.keys()]) {
      this.settle(id, new Response("the developer went offline", { status: 502 }));
    }
    for (const id of [...this.#bodies.keys()]) this.finish(id);
  }

  // The links these requests came with stopped working. `answer` drops what the
  // developer still sends for a request refused here.
  revoke(): void {
    for (const id of this.#waiting.keys()) {
      this.settle(id, new Response("this link was revoked", { status: 403 }));
    }
    for (const [id, body] of this.#bodies) {
      this.cancel(id);
      body.close();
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
