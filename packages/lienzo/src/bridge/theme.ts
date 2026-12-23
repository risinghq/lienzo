import type { PageTheme } from "../protocol.ts";

type Marks = Pick<PageTheme, "attributes" | "classes">;

// A page that puts its own theme back each time would never let go of the
// thread.
const MOST_RETURNS = 50;

// Runs in the page, also by itself in a page a screenshot opens, so it uses
// nothing from outside.
export function markRoot({ attributes, classes }: Marks) {
  const root = document.documentElement;

  for (const [name, value] of Object.entries(attributes)) {
    if (root.getAttribute(name) === value) continue;
    if (value === null) root.removeAttribute(name);
    else root.setAttribute(name, value);
  }
  for (const [name, on] of Object.entries(classes)) {
    if (root.classList.contains(name) !== on) root.classList.toggle(name, on);
  }
}

// What the root holds now, of the names in `marks`.
function heldOf(marks: Marks): Marks {
  const root = document.documentElement;
  const attributes = Object.keys(marks.attributes).map((name) => [name, root.getAttribute(name)]);
  const classes = Object.keys(marks.classes).map((name) => [name, root.classList.contains(name)]);

  return { attributes: Object.fromEntries(attributes), classes: Object.fromEntries(classes) };
}

// Keeps the page in a theme by the class or attribute its stylesheets look for
// on the root. The page may set its own as it starts, so the theme goes back on
// after it, and what the page chose comes back when the theme goes.
export function themeIn() {
  let on: Marks | null = null;
  let own: Marks | null = null;
  let returns = 0;

  const watch = new MutationObserver(() => {
    if (!on || returns >= MOST_RETURNS) return;
    const held = heldOf(on);
    if (JSON.stringify(held) === JSON.stringify({ attributes: on.attributes, classes: on.classes }))
      return;

    returns += 1;
    own = held;
    markRoot(on);
  });

  return (theme: PageTheme | null) => {
    watch.disconnect();
    if (own) markRoot(own);

    returns = 0;
    on = theme;
    own = theme && heldOf(theme);
    if (!theme) return;

    markRoot(theme);
    watch.observe(document.documentElement, { attributes: true });
  };
}
