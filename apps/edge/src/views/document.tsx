import type { Child, FC } from "hono/jsx";
import { css, Style } from "hono/css";
import { HtmlEscapedCallbackPhase, resolveCallback } from "hono/utils/html";
import { FONT_FACE, MARK, UI } from "../lib/tokens.ts";

// A class that sets `display` would show an element marked `hidden`.
const HIDDEN = "[hidden]{display:none!important}";

type Shown = {
  title: string;
  body: ReturnType<typeof css>;

  // Where the site's files are, when the page is not on the site's own host.
  // Another host cannot load the font, so the page then keeps the system's.
  site?: string;
  children?: Child;
};

export const Document: FC<Shown> = ({ title, body, site, children }) => (
  <html lang="en">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width" />
      <title>{title}</title>
      <link rel="icon" type="image/svg+xml" href={`${site ?? ""}${MARK}`} />
      <link rel="stylesheet" href={`${site ?? ""}${UI}`} />
      <style
        dangerouslySetInnerHTML={{ __html: site === undefined ? HIDDEN + FONT_FACE : HIDDEN }}
      />
      <Style />
    </head>
    <body class={body}>{children}</body>
  </html>
);

export async function respond(
  page: { toString(): string | Promise<string> },
  status = 200,
): Promise<Response> {
  const tree = await page.toString();
  const document = await resolveCallback(tree, HtmlEscapedCallbackPhase.Stringify, false, {});

  return new Response(`<!doctype html>${document}`, {
    status,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}
