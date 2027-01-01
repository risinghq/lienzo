import { flat, isBlank } from "../source/pieces.ts";
import { LANDING_MS, showAhead } from "./ahead.ts";
import { take } from "./focus.ts";

// Text typed over in the page itself. The page's own text node stays where it
// is, emptied, with a field beside it: a framework that lost its node would
// break on its next update.

type Told = {
  // Opened on a node, before anyone knows whether the source states its text.
  began: (id: number, text: string, parent: Element) => void;
  // The new text, or none when it was left as it was.
  ended: (id: number, text: string | null) => void;
};

type Open = {
  id: number;
  node: Text;
  raw: string;
  shown: string;
  field: HTMLElement;
  // The space after the words, which the field does not hold.
  after: Text;
  // Whether the page draws spaces and new lines as they are.
  isVerbatim: boolean;
};

const FIELD = "lienzo-text";
const STYLE = `${FIELD}{all:unset!important;white-space-collapse:preserve!important;user-select:text!important;-webkit-user-modify:read-write-plaintext-only!important;cursor:text!important}`;

// Elements that a space presses.
const PRESSED = "button, summary";

function shownIn(node: Text): DOMRect[] {
  const range = document.createRange();
  range.selectNode(node);

  return [...range.getClientRects()];
}

const wordsIn = (element: Element) =>
  [...element.childNodes].filter(
    (child): child is Text => child instanceof Text && !isBlank(child.data),
  );

// The text at the point, or the only one the element has.
function textAt(element: Element, { x, y }: { x: number; y: number }): Text | undefined {
  const texts = wordsIn(element);
  const pointed = texts.find((text) =>
    shownIn(text).some((box) => box.left <= x && x <= box.right && box.top <= y && y <= box.bottom),
  );

  return pointed ?? (texts.length === 1 ? texts[0] : undefined);
}

export function writingIn({ began, ended }: Told) {
  let open: Open | undefined;
  let counter = 0;
  // The new texts, until the source has taken them.
  const ahead = new Map<number, ReturnType<typeof showAhead>>();

  const sheet = new CSSStyleSheet();
  sheet.replaceSync(STYLE);

  function start(node: Text) {
    const parent = node.parentElement;
    if (!(parent instanceof HTMLElement)) return;

    const raw = node.data;
    const isVerbatim = getComputedStyle(parent).whiteSpaceCollapse.startsWith("preserve");
    const [lead] = /^\s*/.exec(raw)!;
    const [trail] = /\s*$/.exec(raw)!;
    const shown = isVerbatim ? raw.trim() : flat(raw);

    const field = document.createElement(FIELD);
    field.setAttribute("contenteditable", "plaintext-only");
    field.textContent = shown;
    const after = document.createTextNode(trail);
    if (!document.adoptedStyleSheets.includes(sheet)) document.adoptedStyleSheets.push(sheet);
    node.data = lead;
    node.after(field, after);

    open = { id: ++counter, node, raw, shown, field, after, isVerbatim };
    take(field);
    getSelection()?.selectAllChildren(field);
    field.addEventListener("blur", () => end());

    began(open.id, flat(raw), parent);
  }

  function close(): Open | undefined {
    const closed = open;
    // Taking the field away blurs it, which asks to close again.
    open = undefined;
    closed?.field.remove();
    closed?.after.remove();

    return closed;
  }

  // The page shows the new text from here on, before the source has it.
  function end(keep = true) {
    const closed = close();
    if (!closed) return;

    const { id, node, raw, shown, field, isVerbatim } = closed;
    const typed = field.textContent ?? "";
    const text = isVerbatim ? typed.trim() : flat(typed);
    const isNew = keep && text !== "" && text !== shown;
    node.data = raw;
    if (isNew) {
      ahead.set(
        id,
        showAhead(
          node,
          raw.replace(raw.trim(), () => text),
        ),
      );
    }

    ended(id, isNew ? text : null);
  }

  // Whether the event is the field's own, which neither the page nor the canvas
  // acts on.
  function holds(event: Event): boolean {
    return open !== undefined && event.composedPath().includes(open.field);
  }

  function key(event: KeyboardEvent) {
    event.stopPropagation();
    if (!open || event.isComposing) return;

    const isPressing = event.key === " " && open.field.closest(PRESSED) !== null;
    if (event.key !== "Enter" && event.key !== "Escape" && !isPressing) return;

    event.preventDefault();
    if (event.type !== "keydown") return;
    // The Enter that opened the field may still be down.
    if (isPressing) document.execCommand("insertText", false, " ");
    else if (!event.repeat) end(event.key === "Enter");
  }

  return {
    get on() {
      return open !== undefined;
    },
    holds,
    key,
    end,

    startAt(element: Element, point: { x: number; y: number }) {
      const text = textAt(element, point);
      if (text) start(text);
    },

    startIn(element: Element) {
      const [text] = wordsIn(element);
      if (text) start(text);
    },

    // The source has the text, which the page is about to draw itself, or the
    // page says the old one again.
    settle(id: number, keep: boolean) {
      if (open?.id === id && !keep) end(false);

      const shown = ahead.get(id);
      ahead.delete(id);
      if (keep) setTimeout(() => shown?.back(), LANDING_MS);
      else shown?.back();
    },

    // An update of the page can take the element, and the field with it.
    check() {
      if (open && !open.field.isConnected) end(false);
    },
  };
}
