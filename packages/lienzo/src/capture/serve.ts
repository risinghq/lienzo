import path from "node:path";

export type Served = { origin: string; close(): void };

// Serves a build's output folder on a free port. A path with no file falls back
// to the root page, as a single-page app's host does.
export function serveBuild(output: string): Served {
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(request) {
      const { pathname } = new URL(request.url);
      const relative = decodeURIComponent(pathname).replace(/^\/+/, "");
      const file = path.resolve(
        output,
        relative.endsWith("/") || !relative ? `${relative}index.html` : relative,
      );
      if (file !== output && !file.startsWith(`${output}${path.sep}`))
        return new Response("", { status: 403 });

      const page = path.extname(file) === "" ? [path.join(output, "index.html")] : [];
      for (const candidate of [file, ...page]) {
        const found = Bun.file(candidate);
        if (await found.exists()) return new Response(found);
      }

      return new Response("", { status: 404 });
    },
  });

  return { origin: `http://127.0.0.1:${server.port}`, close: () => void server.stop(true) };
}
