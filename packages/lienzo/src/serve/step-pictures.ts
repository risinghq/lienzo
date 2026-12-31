// Draws how the page looked after a step, for the history. A canvas asks once
// its edits rest, and says which view it was worked in. Only the last step can
// be drawn, since the files have moved on from the others.
import { sharedContext } from "../media/chrome.ts";
import { drawView } from "../media/screenshot.ts";
import type { LogFile } from "../project/log-file.ts";
import type { PageView } from "../protocol.ts";
import type { Visitor, Who } from "./frame-pictures.ts";

type Wanted = { visitor: Visitor; view: PageView };

type Past = {
  // The step the files are as now, or undefined when they are as no step left them.
  newest(): number | undefined;
  drawn(): void;
};

async function draw({ visitor: { site, signedIn }, view }: Wanted): Promise<Uint8Array> {
  const context = await sharedContext(site, signedIn);
  try {
    const url = new URL(view.path, site).href;

    return (await context.withPage(view, (page) => drawView(page, url, view))).png;
  } finally {
    await context.close();
  }
}

export function stepPictures(
  log: Pick<LogFile<PageView>, "pictures" | "keepPicture" | "pngOf">,
  past: Past,
) {
  const waiting = new Map<Who, Wanted>();
  let isDrawing = false;

  const viewsFor = (who: Who) =>
    new Map(
      log
        .pictures()
        .filter((picture) => picture.who === who)
        .map(({ entry, view }) => [entry, view]),
    );

  // A step made while its page was drawn may show in the picture, so the
  // picture belongs to neither.
  async function drawOne(wanted: Wanted) {
    const { who } = wanted.visitor;
    const entry = past.newest();
    if (entry === undefined || log.pngOf(entry, who)) return;

    const png = await draw(wanted);
    if (past.newest() !== entry) return;

    log.keepPicture({ entry, who, view: wanted.view }, png);
    past.drawn();
  }

  async function drawAll() {
    if (isDrawing) return;
    isDrawing = true;

    for (const [who, wanted] of waiting) {
      waiting.delete(who);
      // Without a Chrome, or with a page that does not load, the step has none.
      await drawOne(wanted).catch(() => {});
    }

    isDrawing = false;
  }

  return {
    viewsFor,
    pngOf: (entry: number, who: Who) => log.pngOf(entry, who),

    want(visitor: Visitor, view: PageView) {
      waiting.set(visitor.who, { visitor, view });
      void drawAll();
    },
  };
}
