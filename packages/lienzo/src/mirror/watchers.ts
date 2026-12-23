import { MirrorHost } from "./host.ts";

// A viewer's open socket. Its data is the key of the frame it watches.
export type Watcher = Bun.ServerWebSocket<string>;

// The mirrors of one site, sent straight to the sockets that watch them. A
// share's mirrors go through the edge instead, which holds the sockets.
export class Watchers {
  readonly #sockets = new Map<string, Set<Watcher>>();
  readonly #host: MirrorHost;

  constructor(site: string) {
    this.#host = new MirrorHost({
      site,
      send: (delivery) => {
        const packet = JSON.stringify(delivery);
        for (const socket of this.#sockets.get(delivery.frame) ?? []) socket.send(packet);
      },
    });
  }

  // A mirror starts with a snapshot of the page, so each new watcher opens the
  // page again for everyone who watches it.
  join(socket: Watcher): void {
    const watching = this.#sockets.get(socket.data) ?? new Set();
    this.#sockets.set(socket.data, watching.add(socket));
    this.#host.order({ watch: socket.data });
  }

  leave(socket: Watcher): void {
    const watching = this.#sockets.get(socket.data);
    if (!watching?.delete(socket) || watching.size > 0) return;

    this.#sockets.delete(socket.data);
    this.#host.order({ unwatch: socket.data });
  }

  dismiss(): void {
    for (const watching of this.#sockets.values()) {
      for (const socket of watching) socket.close(1008, "revoked");
    }
  }

  close(): Promise<void> {
    this.dismiss();

    return this.#host.close();
  }
}
