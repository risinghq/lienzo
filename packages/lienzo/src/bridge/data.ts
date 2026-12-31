import {
  DATA_NAME,
  FAILED_MARK,
  type DataKind,
  type DataState,
  type PageRequests,
} from "../protocol.ts";

// Shows a page in one state of its data: still loading, with none, or failed.
//
// It wraps `fetch` and `XMLHttpRequest` before any script of the page runs, and
// changes only the requests that the state names. The state is in the window's
// name, which the page can read at once and keeps when it reloads.

const FAILED = 500;
const FAILED_TEXT = "Internal Server Error";
const FAILURE = JSON.stringify({ error: FAILED_TEXT, message: FAILED_TEXT });

// A larger answer is not looked into.
const MOST_READ = 1_000_000;

// How long to wait for the answers of requests on their way.
const SETTLE_MS = 3000;
const QUIET_MS = 300;

const COUNTS =
  /^(total|count|size|length|(total|item|page|row)_?(count|items|pages|rows|results|elements))$/i;

// The state that a request of this name is in, if any.
type KindOf = (name: string | null) => DataKind | null;

// Whether each request that answered with JSON has a list in it.
const answered = new Map<string, boolean>();
let underWay = 0;
let lastAt = 0;

// Names a request without its query, which often holds a time or a cursor.
export function requestName(method: string, address: string | URL): string | null {
  const url = URL.parse(address, document.baseURI);
  if (!url || !/^https?:$/.test(url.protocol)) return null;

  const isOwn = url.origin === location.origin;
  if (isOwn && /^\/(__lienzo|_next|@vite|@id|@fs)\//.test(url.pathname)) return null;

  return `${method.toUpperCase()} ${isOwn ? "" : url.origin}${url.pathname}`;
}

const isJson = (type: string | null | undefined) => /[/+]json\b/i.test(type ?? "");

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

function hasList(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0;

  return isObject(value) && Object.values(value).some(hasList);
}

// The same answer without a row: every list empty and every count of one zero.
export function emptied(value: unknown): unknown {
  if (Array.isArray(value)) return [];
  if (!isObject(value)) return value;

  return Object.fromEntries(
    Object.entries(value).map(([key, held]) => [
      key,
      typeof held === "number" && COUNTS.test(key) ? 0 : emptied(held),
    ]),
  );
}

function emptiedText(text: string): string {
  try {
    return JSON.stringify(emptied(JSON.parse(text)));
  } catch {
    return text;
  }
}

function note(name: string, text: string) {
  if (text.length > MOST_READ) return void answered.set(name, answered.get(name) ?? false);

  try {
    answered.set(name, hasList(JSON.parse(text)) || answered.get(name) === true);
  } catch {
    // It says it is JSON and is not.
  }
}

function began() {
  underWay++;
}

function ended() {
  underWay--;
  lastAt = performance.now();
}

// The requests a state applies to: those that bring lists when any does, since
// the others are mostly the session and the settings around the page.
export async function requestsOf(): Promise<PageRequests> {
  const until = performance.now() + SETTLE_MS;
  const isSettled = () => underWay === 0 && performance.now() - lastAt > QUIET_MS;
  while (!isSettled() && performance.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }

  const names = [...answered.keys()];
  const lists = names.filter((name) => answered.get(name));
  if (lists.length > 0) return { of: lists, hasLists: true };

  return { of: names.filter((name) => !name.endsWith(".json")), hasLists: false };
}

function stateIn(name: string): DataState | null {
  if (!name.startsWith(DATA_NAME)) return null;

  try {
    return JSON.parse(name.slice(DATA_NAME.length)) as DataState;
  } catch {
    return null;
  }
}

// A request that nothing answers, until the page gives up on it.
function never(signal: AbortSignal | null | undefined): Promise<never> {
  return new Promise((_, reject) => {
    if (signal?.aborted) return reject(signal.reason);

    signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
}

function wrapFetch(kindOf: KindOf) {
  const send = window.fetch;

  async function noted(name: string, sent: Promise<Response>): Promise<Response> {
    began();
    try {
      const response = await sent;
      if (isJson(response.headers.get("content-type"))) {
        began();
        void response
          .clone()
          .text()
          .then((text) => note(name, text))
          .catch(() => {})
          .finally(ended);
      }

      return response;
    } finally {
      ended();
    }
  }

  async function withoutRows(sent: Promise<Response>): Promise<Response> {
    const response = await sent;
    if (!isJson(response.headers.get("content-type"))) return response;

    const { status, statusText, url } = response;
    const headers = new Headers(response.headers);
    headers.delete("content-length");
    headers.delete("content-encoding");

    const empty = new Response(emptiedText(await response.text()), { status, statusText, headers });
    Object.defineProperty(empty, "url", { value: url });

    return empty;
  }

  window.fetch = function fetch(input, init) {
    const request = input instanceof Request ? input : undefined;
    const method = init?.method ?? request?.method ?? "GET";
    const name = requestName(method, request?.url ?? String(input));

    switch (kindOf(name)) {
      case "loading":
        return never(init?.signal ?? request?.signal);
      case "error":
        performance.mark(FAILED_MARK);
        return Promise.resolve(
          new Response(FAILURE, {
            status: FAILED,
            statusText: FAILED_TEXT,
            headers: { "content-type": "application/json" },
          }),
        );
      case "empty":
        return withoutRows(send.call(window, input, init));
      default:
        return name ? noted(name, send.call(window, input, init)) : send.call(window, input, init);
    }
  } as typeof window.fetch;
}

function wrapRequests(kindOf: KindOf) {
  const { open, send } = XMLHttpRequest.prototype;
  const names = new WeakMap<XMLHttpRequest, string | null>();

  const define = (request: XMLHttpRequest, values: Record<string, () => unknown>) => {
    for (const [key, get] of Object.entries(values)) {
      Object.defineProperty(request, key, { configurable: true, get });
    }
  };

  function fail(request: XMLHttpRequest) {
    const body = () => (request.responseType === "json" ? JSON.parse(FAILURE) : FAILURE);

    define(request, {
      readyState: () => XMLHttpRequest.DONE,
      status: () => FAILED,
      statusText: () => FAILED_TEXT,
      response: body,
      responseText: () => FAILURE,
      getAllResponseHeaders: () => () => "content-type: application/json\r\n",
      getResponseHeader: () => (header: string) =>
        header.toLowerCase() === "content-type" ? "application/json" : null,
    });

    request.dispatchEvent(new Event("readystatechange"));
    request.dispatchEvent(new ProgressEvent("load"));
    request.dispatchEvent(new ProgressEvent("loadend"));
  }

  const read = (request: XMLHttpRequest, key: "response" | "responseText") =>
    Reflect.get(XMLHttpRequest.prototype, key, request) as unknown;

  function dropRows(request: XMLHttpRequest) {
    const isRead = () =>
      request.readyState === XMLHttpRequest.DONE &&
      isJson(request.getResponseHeader("content-type"));

    define(request, {
      responseText: () => {
        const text = read(request, "responseText") as string;

        return isRead() ? emptiedText(text) : text;
      },
      response: () => {
        const held = read(request, "response");
        if (!isRead()) return held;
        if (typeof held === "string") return emptiedText(held);

        return request.responseType === "json" ? emptied(held) : held;
      },
    });
  }

  function noteAnswer(request: XMLHttpRequest, name: string) {
    began();
    request.addEventListener(
      "loadend",
      () => {
        const { responseType } = request;
        if (isJson(request.getResponseHeader("content-type"))) {
          if (responseType === "json") note(name, JSON.stringify(request.response));
          else if (responseType === "" || responseType === "text") note(name, request.responseText);
        }
        ended();
      },
      { once: true },
    );
  }

  XMLHttpRequest.prototype.open = function (method: string, url: string | URL, ...rest: unknown[]) {
    names.set(this, requestName(method, url));
    for (const key of [
      "readyState",
      "status",
      "statusText",
      "response",
      "responseText",
      "getAllResponseHeaders",
      "getResponseHeader",
    ]) {
      Reflect.deleteProperty(this, key);
    }

    return Reflect.apply(open, this, [method, url, ...rest]);
  };

  XMLHttpRequest.prototype.send = function (body) {
    const name = names.get(this) ?? null;

    switch (kindOf(name)) {
      case "loading":
        return;
      case "error":
        performance.mark(FAILED_MARK);
        setTimeout(() => fail(this));
        return;
      case "empty":
        dropRows(this);
        break;
      default:
        if (name) noteAnswer(this, name);
    }

    send.call(this, body);
  };
}

export function wireData() {
  const state = stateIn(window.name);
  const named = new Set(state?.of);
  const kindOf = (name: string | null) => (state && name && named.has(name) ? state.as : null);

  wrapFetch(kindOf);
  wrapRequests(kindOf);
}

export const isInState = () => stateIn(window.name) !== null;
