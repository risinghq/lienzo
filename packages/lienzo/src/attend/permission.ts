import path from "node:path";
import type {
  PermissionOption,
  RequestPermissionResponse,
  ToolCallUpdate,
  ToolKind,
} from "@agentclientprotocol/sdk";
import { ownCallOf } from "./tool.ts";

const TOUCHES_FILES = new Set<ToolKind | null | undefined>([
  "read",
  "search",
  "edit",
  "delete",
  "move",
]);

const WRITES_FILES = new Set<ToolKind | null | undefined>(["edit", "delete", "move"]);

// Writing in `.git` can run code later, through a hook or the config.
function isInside(root: string, file: string): boolean {
  const relative = path.relative(root, path.resolve(root, file));
  const names = relative.split(path.sep);

  return names[0] !== ".." && !names.includes(".git") && !path.isAbsolute(relative);
}

type Asked = {
  root: string;
  sandboxed: boolean;
  call: ToolCallUpdate;
  options: PermissionOption[];
  // Waits until no other agent holds the files, by their paths from the root.
  // False when they stay held.
  hold: (files: string[]) => Promise<boolean>;
};

// What an agent may do while nobody watches it: call lienzo, and touch the
// project's files. A shell command or a fetch is refused.
async function isAllowed({ root, sandboxed, call, hold }: Asked): Promise<boolean> {
  if (ownCallOf(call) !== undefined) return true;

  const { kind, locations } = call;
  const files = (locations ?? []).map((location) => location.path);
  if (sandboxed || !TOUCHES_FILES.has(kind) || files.length === 0) return false;
  if (!files.every((file) => isInside(root, file))) return false;

  return (
    !WRITES_FILES.has(kind) ||
    hold(files.map((file) => path.relative(root, path.resolve(root, file))))
  );
}

export async function permit(asked: Asked): Promise<RequestPermissionResponse> {
  const { options } = asked;
  const allowed = await isAllowed(asked);

  const wanted = allowed ? "allow_once" : "reject_once";
  const option = options.find((one) => one.kind === wanted);

  return {
    outcome: option ? { outcome: "selected", optionId: option.optionId } : { outcome: "cancelled" },
  };
}
