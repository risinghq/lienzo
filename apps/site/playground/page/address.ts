import type { ShownVersion } from "../../../../packages/lienzo/src/protocol.ts";

// The project's pages read their own address, `/studio`, while the frame loads
// one page for all of them, with that address behind the `#`.
const PAGE = "/playground/page#";

export function openAddress() {
  const address = decodeURIComponent(location.hash.slice(1)) || "/";

  history.replaceState(null, "", address);
}

// The browser goes to the `#` of an address before the project has drawn.
// `scrollIntoView` would also scroll the page around this one.
export function goToPlace() {
  const place = location.hash && document.querySelector(location.hash);

  if (place) scrollTo(0, scrollY + place.getBoundingClientRect().top);
}

// `?shows=top:on-the-wall` opens the page on a version, where no canvas is
// there to ask for it.
export function versionIn(address: string): ShownVersion | null {
  const [variation, version] = new URL(address).searchParams.get("shows")?.split(":") ?? [];

  return variation && version ? { variation, version } : null;
}

// A link of the project leads to the same page with another address. One to a
// place in this page needs nothing.
export function followLinks() {
  document.addEventListener("click", (event) => {
    const link = (event.target as Element).closest?.("a");
    if (!link || event.defaultPrevented) return;

    const to = new URL(link.href);
    if (to.origin !== location.origin || to.pathname === location.pathname) return;

    event.preventDefault();
    location.href = `${PAGE}${to.pathname}${to.hash}`;
  });
}
