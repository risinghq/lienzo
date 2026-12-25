import { afterEach, beforeEach, expect, test } from "bun:test";
import { openAhead, withPage } from "../src/serve/chrome.ts";

// Stands in for a dev server: it counts the loads of its page, says which one
// each was, and can tell the open pages that a file changed.
const PAGE = (load: number) =>
  `<h1>${load}</h1><script>new WebSocket("ws://" + location.host + "/hot")</script>`;

let loads: number;
let server: ReturnType<typeof serve>;

function serve() {
  return Bun.serve({
    port: 0,
    fetch(request, self) {
      const { pathname } = new URL(request.url);
      if (pathname === "/hot") return self.upgrade(request) ? undefined : new Response();
      if (pathname !== "/") return new Response(null, { status: 404 });

      return new Response(PAGE(++loads), { headers: { "content-type": "text/html" } });
    },
    websocket: {
      open(socket) {
        socket.subscribe("changes");
        socket.send("connected");
      },
      message() {},
    },
  });
}

beforeEach(() => {
  loads = 0;
  server = serve();
});

afterEach(() => server.stop(true));

const view = (width = 800) => ({
  url: `${server.url}`,
  options: { viewport: { width, height: 600 } },
});

const headingIn = (width?: number, mayBeAhead = true) =>
  withPage(view(width), async (page) => page.textContent("h1"), { mayBeAhead });

async function isOpen() {
  while (server.subscriberCount("changes") === 0) await Bun.sleep(20);
  // Past the moment in which a page may still be greeted.
  await Bun.sleep(600);
}

test("a page opened ahead serves one drawing, of its own page and size", async () => {
  openAhead(view());
  openAhead(view());
  await isOpen();
  expect(loads).toBe(1);

  expect(await headingIn(400)).toBe("2");
  expect(await headingIn(800, false)).toBe("3");
  expect(await headingIn()).toBe("1");
  expect(await headingIn()).toBe("4");
}, 20_000);

test("a page opened ahead is not drawn once its files have changed", async () => {
  openAhead(view());
  await isOpen();
  server.publish("changes", "update");
  await Bun.sleep(200);

  expect(await headingIn()).toBe("2");
}, 20_000);
