import { DurableObject } from "cloudflare:workers";
import { MIRROR_PATH, type Delivery, type Order } from "@risinghq/lienzo/mirror/transport";
import {
  CARRIES_SOCKETS,
  decode,
  EMPTY,
  encode,
  messageFrame,
  messageOf,
  type Frame,
  type SocketHead,
} from "@risinghq/lienzo/share/frame";
import { raise, refusal } from "../lib/epoch.ts";
import { DEVELOPER, Relay } from "./relay.ts";

const VIEWER = "viewer:";
const PAGE = "page:";
const MAX_FRAME_NAME = 200;

const viewerTag = (frame: string) => `${VIEWER}${frame}`;
const pageTag = (id: string) => `${PAGE}${id}`;

type Developer = { carriesSockets: boolean };

// A socket's tag says whose it is: none for the developer's own, `viewer:` for
// one that watches a mirrored frame, `page:` for one a page opened. The tags
// outlive the room, which may sleep between messages.
export class ShareRoom extends DurableObject {
  private readonly relay = new Relay((bytes) => {
    const developer = this.developer();
    if (!developer) return false;
    developer.send(bytes);

    return true;
  });

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get(DEVELOPER) === "1") return this.join(request);

    const refused = await refusal(this.ctx.storage, request);
    if (refused) return refused;
    if (new URL(request.url).pathname === MIRROR_PATH) return this.watch(request);
    if (request.headers.get("upgrade") !== null) return this.openSocket(request);

    return this.relay.request(request);
  }

  // Every socket but the developer's was opened with a link that no longer works.
  async raiseEpoch(epoch: number): Promise<void> {
    await raise(this.ctx.storage, epoch);
    this.relay.revoke();
    for (const socket of this.ctx.getWebSockets()) {
      if (this.ctx.getTags(socket).length > 0) socket.close(1008, "revoked");
    }
  }

  private join(request: Request): Response {
    const replaced = this.developer();
    if (replaced) {
      replaced.close(1000, "replaced");
      this.disconnect();
    }

    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({
      carriesSockets: request.headers.get(CARRIES_SOCKETS) === "1",
    } satisfies Developer);

    return new Response(null, { status: 101, webSocket: client });
  }

  private watch(request: Request): Response {
    const frame = new URL(request.url).searchParams.get("frame");
    if (!frame || frame.length > MAX_FRAME_NAME)
      return new Response("name a frame", { status: 400 });

    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, [viewerTag(frame)]);
    this.order({ watch: frame });

    return new Response(null, { status: 101, webSocket: client });
  }

  private openSocket(request: Request): Response {
    const developer = this.developer();
    if (!developer) return new Response("the developer is offline", { status: 502 });
    if (!(developer.deserializeAttachment() as Developer | null)?.carriesSockets) {
      return new Response("the developer's lienzo is too old for this", { status: 501 });
    }

    const id = crypto.randomUUID();
    const { pathname, search } = new URL(request.url);
    const offered = request.headers.get("sec-websocket-protocol");
    const protocols = offered?.split(",").map((name) => name.trim()) ?? [];
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, [pageTag(id)]);
    this.tell({
      head: { socket: id, event: "open", path: `${pathname}${search}`, protocols },
      body: EMPTY,
    });

    // A browser drops a socket whose answer names none of the protocols it offered.
    return new Response(null, {
      status: 101,
      webSocket: client,
      headers: protocols[0] ? { "sec-websocket-protocol": protocols[0] } : {},
    });
  }

  private developer(): WebSocket | undefined {
    return this.ctx
      .getWebSockets()
      .find(
        (socket) => socket.readyState === WebSocket.OPEN && this.ctx.getTags(socket).length === 0,
      );
  }

  // A socket closed on this side stays listed until the browser answers, and
  // sending on it throws.
  private open(tag: string): WebSocket[] {
    return this.ctx.getWebSockets(tag).filter((socket) => socket.readyState === WebSocket.OPEN);
  }

  private order(order: Order) {
    this.developer()?.send(JSON.stringify(order));
  }

  private tell(frame: Frame) {
    this.developer()?.send(encode(frame));
  }

  // The developer's connection ended, and with it all that it carried.
  private disconnect() {
    this.relay.abandon();
    for (const socket of this.ctx.getWebSockets()) {
      if (this.ctx.getTags(socket)[0]?.startsWith(PAGE)) socket.close(1012, "disconnected");
    }
  }

  // Only the developer's socket may answer a request or deliver a frame.
  override webSocketMessage(socket: WebSocket, message: string | ArrayBuffer): void {
    const [tag] = this.ctx.getTags(socket);
    if (tag === undefined) this.hearDeveloper(message);
    else if (tag.startsWith(PAGE)) this.tell(messageFrame(tag.slice(PAGE.length), message));
  }

  private hearDeveloper(message: string | ArrayBuffer) {
    if (typeof message === "string") {
      const { frame } = JSON.parse(message) as Delivery;
      for (const viewer of this.open(viewerTag(frame))) viewer.send(message);

      return;
    }

    const { head, body } = decode(message);
    if ("socket" in head) this.passToPage({ head, body });
    else this.relay.receive({ head, body });
  }

  private passToPage(frame: Frame<SocketHead>) {
    for (const socket of this.open(pageTag(frame.head.socket))) {
      if (frame.head.event === "close") socket.close(1000);
      else socket.send(messageOf(frame));
    }
  }

  override webSocketClose(socket: WebSocket): void {
    const [tag] = this.ctx.getTags(socket);
    if (tag === undefined) {
      if (!this.developer()) this.disconnect();
    } else if (tag.startsWith(PAGE)) {
      this.tell({ head: { socket: tag.slice(PAGE.length), event: "close" }, body: EMPTY });
    } else {
      const others = this.ctx.getWebSockets(tag).filter((viewer) => viewer !== socket);
      if (others.length === 0) this.order({ unwatch: tag.slice(VIEWER.length) });
    }
  }
}
