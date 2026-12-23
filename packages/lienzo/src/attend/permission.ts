import path from "node:path";
import type {
  PermissionOption,
  RequestPermissionResponse,
  ToolCallUpdate,
  ToolKind,
} from "@agentclientprotocol/sdk";

const TOUCHES_FILES = new Set<ToolKind | null | undefined>([
  "read",
  "search",
  "edit",
  "delete",
  "move",
]);

// Writing in `.git` can run code later, through a hook or the config.
function isInside(root: string, file: string): boolean {
  const relative = path.relative(root, path.resolve(root, file));
  const names = relative.split(path.sep);

  return names[0] !== ".." && !names.includes(".git") && !path.isAbsolute(relative);
}

// Claude names the tool. Codex marks the call as one to an MCP server and gives
// the server's name.
function isOwnTool({ name, rawInput, _meta }: ToolCallUpdate): boolean {
  if (name?.startsWith("mcp__lienzo__")) return true;

  return (
    _meta?.is_mcp_tool_call === true && (rawInput as { server?: unknown })?.server === "lienzo"
  );
}

type Asked = {
  root: string;
  sandboxed: boolean;
  call: ToolCallUpdate;
  options: PermissionOption[];
};

// What an agent may do while nobody watches it: call lienzo, and touch the
// project's files. A shell command or a fetch is refused.
export function permit({ root, sandboxed, call, options }: Asked): RequestPermissionResponse {
  const { kind, locations } = call;
  const files = (locations ?? []).map((location) => location.path);
  const allowed =
    isOwnTool(call) ||
    (!sandboxed &&
      TOUCHES_FILES.has(kind) &&
      files.length > 0 &&
      files.every((file) => isInside(root, file)));

  const wanted = allowed ? "allow_once" : "reject_once";
  const option = options.find((one) => one.kind === wanted);

  return {
    outcome: option ? { outcome: "selected", optionId: option.optionId } : { outcome: "cancelled" },
  };
}
