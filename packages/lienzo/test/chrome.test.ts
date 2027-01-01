import { afterEach, beforeEach, expect, test } from "bun:test";
import { openAhead, withPage } from "../src/media/chrome.ts";

// Stands in for a dev server: it counts the loads of its page, says which one
// each was, and can tell the open pages that a file changed. The page echoes
// each frame it gets, and says when the moment it may still be greeted passed.
const PAGE = (load: number) =>
  `<h1>${load}</h1><script>
    const s = new WebSocket("ws://" + location.host + "/hot");
    addEventListener("load", () => setTimeout(function settled() {
      if (s.readyState === 1) s.send("settled"); else setTimeout(settled, 20);
    }, 200));
    s.onmessage = () => s.send("heard");
  </script>`;

let loads: number;
let heard: number;
let settledAt: Promise<void>;
let settle: () => void;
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
      message(_socket, data) {
        if (data === "settled") settle();
        else heard++;
      },
    },
  });
}

beforeEach(() => {
  loads = 0;
  heard = 0;
  ({ promise: settledAt, resolve: settle } = Promise.withResolvers());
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
  await settledAt;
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

  // A frame that lands inside the page's greeting window does not mark it
  // stale, and nothing tells the test when the window closed: publish again
  // and ask for a page again until the server has to serve a new one.
  for (const deadline = Date.now() + 10_000; loads === 1; await Bun.sleep(20)) {
    if (Date.now() > deadline) throw new Error("the changed page was never dropped");
    const sent = heard;
    server.publish("changes", "update");
    openAhead(view());
    for (; heard === sent && Date.now() < deadline; await Bun.sleep(20));
  }

  expect(await headingIn()).toBe("2");
}, 20_000);
