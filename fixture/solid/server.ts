import { createServer } from "vite";

// Renders every page on the server, with no client script, as a static site's
// dev server does.
const server = await createServer({ root: import.meta.dirname, appType: "custom" });

server.middlewares.use(async (_request, response, next) => {
  try {
    const { render } = (await server.ssrLoadModule(
      "/src/render.tsx",
    )) as typeof import("./src/render.tsx");
    response.setHeader("content-type", "text/html; charset=utf-8");
    response.end(render("/src/style.css?direct"));
  } catch (error) {
    next(error);
  }
});

await server.listen();
