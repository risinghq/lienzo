// How long a page may stay empty once it has loaded before it counts as drawn.
export const EMPTY_MS = 5_000;

// Whether the page shows anything. It also runs alone, in a page the server
// opens, so it uses nothing from here.
export const holdsSomething = () =>
  (document.body?.innerText.trim() ?? "") !== "" ||
  document.querySelector("img, svg, canvas, video") !== null;

// Calls `drawn` once the page shows something. An app is empty until its
// scripts ran, which is after this one. No animation frame is waited for: a
// page out of view has none.
export function whenDrawn(drawn: () => void) {
  if (holdsSomething()) return drawn();

  const observer = new MutationObserver(() => {
    if (holdsSomething()) finish();
  });
  let empty: ReturnType<typeof setTimeout> | undefined;

  function finish() {
    observer.disconnect();
    clearTimeout(empty);
    removeEventListener("load", onLoad);
    drawn();
  }

  function onLoad() {
    empty = setTimeout(finish, EMPTY_MS);
  }

  observer.observe(document, { childList: true, subtree: true, characterData: true });
  if (document.readyState === "complete") onLoad();
  else addEventListener("load", onLoad, { once: true });
}
