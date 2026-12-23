import path from "node:path";
import type { ToolCallUpdate } from "@agentclientprotocol/sdk";
import { isRead } from "../commands/registry.ts";
import { parseLocation } from "../source/location.ts";
import { ownCallOf } from "./tool.ts";

const onFile = (verb: string, file: string | undefined) => file && `${verb} ${path.basename(file)}`;

function withLienzo(tool: string, at: unknown): string | undefined {
  if (tool.endsWith(".screenshot")) return "Looking at the page";
  if (tool === "note.reply" || tool === "note.resolve") return "Answering";

  const file = typeof at === "string" ? parseLocation(at).file : undefined;
  return onFile(isRead(tool) || tool.endsWith(".get") ? "Reading" : "Editing", file);
}

// What a person reads while the agent makes a call. The agent's own title for
// it can be a whole shell command or patch. Undefined until the call names its
// file, since an agent announces a call before it has written the arguments.
export function doingOf(call: ToolCallUpdate): string | undefined {
  const own = ownCallOf(call);
  if (own) return withLienzo(own.tool, own.input.at);

  const file = call.locations?.[0]?.path;
  switch (call.kind) {
    case "read":
      return onFile("Reading", file);
    case "edit":
    case "delete":
    case "move":
      return onFile("Editing", file);
    case "search":
      return "Searching the source";
    case "execute":
      return "Running a command";
    default:
      return "Thinking";
  }
}
