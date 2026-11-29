import { DurableObject } from "cloudflare:workers";
import { Relay } from "./relay.ts";

// The header the worker sets on the developer's own connection, and removes
// from every viewer's request.
export const DEVELOPER = "x-lz-developer";

// One room per share. The developer's socket connects with the `x-lz-developer` header;
// every other request is a viewer's, which the room relays to that socket. The
// worker has already checked who may do either.
export class ShareRoom extends DurableObject {
  private readonly relay = new Relay((bytes) => {
    const [developer] = this.ctx.getWebSockets();
    if (!developer) return false;
    developer.send(bytes);

    return true;
  });

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get(DEVELOPER) === "1") {
      // A developer who reconnects replaces the socket the old one left.
      for (const old of this.ctx.getWebSockets()) old.close(1000, "replaced");
      const { 0: client, 1: server } = new WebSocketPair();
      this.ctx.acceptWebSocket(server);

      return new Response(null, { status: 101, webSocket: client });
    }

    return this.relay.request(request);
  }

  override webSocketMessage(_socket: WebSocket, message: string | ArrayBuffer): void {
    if (typeof message !== "string") this.relay.receive(message);
  }

  override webSocketClose(): void {
    if (this.ctx.getWebSockets().length === 0) this.relay.abandon();
  }
}
