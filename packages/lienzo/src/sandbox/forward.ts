import { lookup } from "node:dns/promises";
import net from "node:net";

export type Forwarded = { port: number; close(): Promise<void> };

// Forwards each connection to the port on every interface to the target, as
// bytes, so HTTP and the HMR socket pass alike whatever the framework. The
// dev server keeps listening only where it chose to. Closing ends the open
// connections too, since a browser keeps them alive.
export async function forward(port: number, target: URL): Promise<Forwarded> {
  const open = new Set<net.Socket>();
  const server = net.createServer((client) => {
    open.add(client);
    client.pause();
    const end = (upstream?: net.Socket) => {
      client.destroy();
      upstream?.destroy();
      open.delete(client);
    };
    client.on("error", () => end()).on("close", () => end());
    dial(target).then(
      (upstream) => {
        if (client.destroyed) return void upstream.destroy();
        upstream.on("error", () => end(upstream)).on("close", () => end(upstream));
        client.on("close", () => upstream.destroy());
        client.pipe(upstream).pipe(client);
        client.resume();
      },
      () => end(),
    );
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject).listen(port, "0.0.0.0", resolve);
  });

  return {
    port: (server.address() as net.AddressInfo).port,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        for (const client of open) client.destroy();
      }),
  };
}

// Tries each address the target's host resolves to, in order. A dev server
// may listen on `::1` alone while `localhost` resolves to 127.0.0.1 first, and
// Bun's net.connect dials only the first address.
export async function dial(target: URL): Promise<net.Socket> {
  const host = target.hostname.replace(/^\[(.*)\]$/, "$1");
  const addresses = await lookup(host, { all: true });
  let failure: unknown;
  for (const { address } of addresses) {
    try {
      return await connect(Number(target.port), address);
    } catch (error) {
      failure = error;
    }
  }
  throw failure;
}

function connect(port: number, address: string): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const socket = net.connect(port, address);
    socket.once("connect", () => {
      socket.off("error", reject);
      resolve(socket);
    });
    socket.once("error", reject);
  });
}
