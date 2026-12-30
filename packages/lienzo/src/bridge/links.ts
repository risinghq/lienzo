// A page past these is found by typing its address.
const MOST_LINKS = 200;

// A last part with an extension names a file to download, unless it is a page.
const isFile = (path: string) => /\.(?!html?$)[a-z0-9]+$/i.test(path);

// The addresses on this site that the page links to, each once and without its
// query, in the order the page has them. They are where a route with a
// parameter gets real values.
export function linksOf(page = document, base = page.baseURI): string[] {
  // A mirrored page has no origin of its own, and its base names the site's.
  const { origin } = new URL(base);
  const found = new Set<string>();

  for (const link of page.querySelectorAll("a[href]:not([download])")) {
    if (found.size === MOST_LINKS) break;

    const address = URL.parse(link.getAttribute("href")!, base);
    if (address?.origin === origin && !isFile(address.pathname)) found.add(address.pathname);
  }

  return [...found];
}
