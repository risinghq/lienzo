import { MIRROR_PATH } from "@risinghq/lienzo/mirror/transport";
import { MCP, SAY } from "@risinghq/lienzo/protocol";

// Who calls a session's or a share's host. The edge settles it once for each
// request, and everything the host allows follows from it.
//
//   agent    a token that opens the MCP endpoint and nothing else
//   viewer   a browser that followed a view link; `login` when it signed in
//   editor   a browser that followed an edit link; `login` when it signed in
//   owner    the owner's own CLI, signed in with its token
export type HostCaller =
  | { as: "agent" }
  | { as: "viewer" | "editor"; login: string | undefined }
  | { as: "owner"; login: string };

const READS = ["GET", "HEAD"];

const isUpgrade = (request: Request) => request.headers.get("upgrade") !== null;

const isRead = (request: Request) => READS.includes(request.method);

// Why the host refuses the request of `caller`, or undefined when it does not.
export function refusedOn(caller: HostCaller, request: Request): string | undefined {
  const { origin, pathname } = new URL(request.url);

  if (caller.as === "agent") {
    if (isUpgrade(request)) return "an agent opens no socket";

    return pathname === MCP ? undefined : "an agent token opens only the MCP endpoint";
  }
  if (caller.as === "owner") return undefined;

  // A viewer reads the page and cannot send a command, whatever the path. They
  // only say where they point, for the others at the canvas.
  if (caller.as === "viewer") {
    const says = request.method === "POST" && pathname === SAY;
    if (!isRead(request) && !says) return "a viewer cannot change anything";
    if (pathname === MCP) return "a viewer has no agent";
    if (isUpgrade(request) && pathname !== MIRROR_PATH) {
      return "a viewer opens no socket of the page";
    }
  }

  // Every session is a subdomain of one site, so the browser sends this host's
  // cookie with what another session's page asks of it.
  const from = request.headers.get("origin");
  const isForeign = from !== null && from !== origin;

  return isForeign && (!isRead(request) || isUpgrade(request))
    ? "another site cannot use this session"
    : undefined;
}
