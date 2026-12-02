import { DurableObject } from "cloudflare:workers";
import { MIRROR_PATH, type Delivery, type Order } from "@risinghq/lienzo/mirror/transport";
import { Relay } from "./relay.ts";

export const DEVELOPER = "x-lz-developer";

const VIEWER = "viewer:";
const MAX_FRAME_NAME = 200;

const viewerTag = (frame: string) => `${VIEWER}${frame}`;

export class ShareRoom extends DurableObject {
  private readonly relay = new Relay((bytes) => {
    const developer = this.developer();
    if (!developer) return false;
    developer.send(bytes);

    return true;
  });

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get(DEVELOPER) === "1") return this.accept(this.developer());
    if (new URL(request.url).pathname === MIRROR_PATH) return this.watch(request);

    return this.relay.request(request);
  }

  private accept(replaced: WebSocket | undefined, tags: string[] = []): Response {
    replaced?.close(1000, "replaced");
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, tags);

    return new Response(null, { status: 101, webSocket: client });
  }

  private watch(request: Request): Response {
    const frame = new URL(request.url).searchParams.get("frame");
    if (!frame || frame.length > MAX_FRAME_NAME)
      return new Response("name a frame", { status: 400 });

    const response = this.accept(undefined, [viewerTag(frame)]);
    this.order({ watch: frame });

    return response;
  }

  private developer(): WebSocket | undefined {
    return this.ctx.getWebSockets().find((socket) => this.ctx.getTags(socket).length === 0);
  }

  private order(order: Order) {
    this.developer()?.send(JSON.stringify(order));
  }

  override webSocketMessage(_socket: WebSocket, message: string | ArrayBuffer): void {
    if (typeof message !== "string") return this.relay.receive(message);

    const { frame } = JSON.parse(message) as Delivery;
    for (const viewer of this.ctx.getWebSockets(viewerTag(frame))) viewer.send(message);
  }

  override webSocketClose(socket: WebSocket): void {
    const [tag] = this.ctx.getTags(socket);
    if (tag === undefined) {
      if (!this.developer()) this.relay.abandon();

      return;
    }

    const frame = tag.slice(VIEWER.length);
    const others = this.ctx.getWebSockets(tag).filter((viewer) => viewer !== socket);
    if (others.length === 0) this.order({ unwatch: frame });
  }
}
