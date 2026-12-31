import { API, type Result, type WhereData } from "../protocol.ts";
import { formatLocation } from "../source/location.ts";
import { fibersOver, type Fiber } from "./react.ts";

// Next's dev server says where in the source a frame of a stack is.
const FRAMES = "/__nextjs_original-stack-frames";

// What Next leaves before the file when webpack built the page.
const WEBPACK = /^webpack-internal:\/+\([^)]*\)\//;

// How React names a file that ran on the server.
const SERVER = "about://React/Server/";
const FRAME = /at (?:async )?(.*?) ?\(?(about:\/\/React\/Server\/.*):(\d+):(\d+)\)?$/;

type Asked = {
  file: string;
  methodName: string;
  arguments: string[];
  line1: number;
  column1: number;
};
type Answer = {
  value?: {
    originalStackFrame?: {
      file: string | null;
      line1: number | null;
      column1: number | null;
    } | null;
  };
};

// Kept, since every node under a tag asks for the tag's frame.
const framed = new WeakMap<Error, Asked | undefined>();

function frameOf(stack: Error | null | undefined): Asked | undefined {
  if (!stack) return undefined;
  if (!framed.has(stack)) framed.set(stack, frameIn(stack));

  return framed.get(stack);
}

function frameIn(stack: Error): Asked | undefined {
  const line = stack.stack?.split("\n").find((one) => one.includes(SERVER));
  const found = line && FRAME.exec(line);
  if (!found) return undefined;

  const [, methodName, file, line1, column1] = found;
  return {
    file: file!,
    methodName: methodName!,
    arguments: [],
    line1: Number(line1),
    column1: Number(column1),
  };
}

// The tags a server component wrote for this fiber: its own when it is a client
// component, and those of the server components that drew it, the nearest first.
export function serverTags({ type, _debugStack, _debugInfo }: Fiber): Asked[] {
  const drawnBy = (_debugInfo ?? []).filter(({ name }) => name).toReversed();
  const own = typeof type === "string" ? [] : [_debugStack];

  return [...own, ...drawnBy.map(({ debugStack }) => debugStack)].flatMap(
    (stack) => frameOf(stack) ?? [],
  );
}

// Where each tag is in the source, or undefined for one that is not in the
// project.
export async function placesOf(frames: Asked[]): Promise<(string | undefined)[]> {
  if (frames.length === 0) return [];

  const reply = await fetch(FRAMES, {
    method: "POST",
    body: JSON.stringify({ frames, isServer: true, isEdgeServer: false, isAppDirectory: true }),
  });
  if (!reply.ok) return frames.map(() => undefined);

  return ((await reply.json()) as Answer[]).map(({ value }) => {
    const { file: named, line1, column1 } = value?.originalStackFrame ?? {};
    const file = named?.replace(WEBPACK, "").replace(/^\.\//, "");
    if (!file || !line1 || !column1 || /(^|\/)node_modules\/|^\.\.|:/.test(file)) return undefined;

    return formatLocation({ file, line: line1, column: column1 });
  });
}

const keyOf = ({ file, line1, column1 }: Asked) => `${file}:${line1}:${column1}`;

// Where the element an address names stands now, or null when it is gone.
async function whereIs(at: string): Promise<string | null> {
  const reply = await fetch(`${API}read`, {
    method: "POST",
    body: JSON.stringify([{ name: "element.where", params: { at } }]),
  });
  if (!reply.ok) return null;
  const [result] = (await reply.json()) as Result[];

  return result?.ok ? (result.data as WhereData).place : null;
}

// The frames that are the tag at an address, among those the page had then.
type Learned = { page: string; tags: Set<string> };

const learned = new Map<string, Learned>();
const asking = new Set<string>();

async function learn(at: string, page: string, frames: Asked[]) {
  asking.add(at);
  const [place, places] = await Promise.all([whereIs(at), placesOf(frames)]).catch(
    () => [null, []] as const,
  );
  asking.delete(at);

  const own = frames.filter((_, index) => place !== null && places[index] === place);
  learned.set(at, { page, tags: new Set(own.map(keyOf)) });
}

// The outermost nodes that the tag a server component wrote at an address drew.
// Only the server knows which tag that is. So the first call finds none, and
// `whenLearned` says when to call again. The server is asked again once the
// page is drawn by other tags.
export function serverDrawn(
  at: string,
  nodes: Iterable<Element>,
  whenLearned: () => void,
): Element[] {
  const over = Array.from(nodes, (node) => ({
    node,
    tags: fibersOver(node).flatMap(serverTags),
  }));
  const frames = new Map(over.flatMap(({ tags }) => tags.map((tag) => [keyOf(tag), tag])));
  if (frames.size === 0) return [];

  const page = [...frames.keys()].join("\n");
  const known = learned.get(at);
  if (known?.page !== page && !asking.has(at)) {
    void learn(at, page, [...frames.values()]).then(whenLearned);
  }
  if (!known) return [];

  const drawn: Element[] = [];
  for (const { node, tags } of over) {
    if (drawn.at(-1)?.contains(node)) continue;
    if (tags.some((tag) => known.tags.has(keyOf(tag)))) drawn.push(node);
  }

  return drawn;
}
