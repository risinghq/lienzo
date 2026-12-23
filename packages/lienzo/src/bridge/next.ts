import { formatLocation } from "../source/location.ts";
import type { Fiber } from "./react.ts";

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

function frameOf(stack: Error | null | undefined): Asked | undefined {
  const line = stack?.stack?.split("\n").find((one) => one.includes(SERVER));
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
