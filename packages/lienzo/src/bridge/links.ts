// A page past these is found by typing its address.
const MOST_LINKS = 200;

const LINK = "a[href]:not([download])";

// A last part with an extension names a file to download, unless it is a page.
const isFile = (path: string) => /\.(?!html?$)[a-z0-9]+$/i.test(path);

// The page of this site that a link opens, without its query. A mirrored page
// has no origin of its own, and its base names the site's.
function pageOf(link: Element, base: string): string | null {
  const address = URL.parse(link.getAttribute("href")!, base);
  if (!address || address.origin !== new URL(base).origin) return null;

  return isFile(address.pathname) ? null : address.pathname;
}

// The addresses on this site that the page links to, each once and in the order
// the page has them. They are where a route with a parameter gets real values.
export function linksOf(page = document, base = page.baseURI): string[] {
  const found = new Set<string>();

  for (const link of page.querySelectorAll(LINK)) {
    if (found.size === MOST_LINKS) break;

    const path = pageOf(link, base);
    if (path !== null) found.add(path);
  }

  return [...found];
}

export function linkAt(node: Element): string | null {
  const link = node.closest(LINK);

  return link && pageOf(link, document.baseURI);
}
