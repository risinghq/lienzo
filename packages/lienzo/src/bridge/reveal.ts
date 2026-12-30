// Scrolls so that a node shows between `top` and `height` below it: in the
// middle, or from its top when it is taller. One in view stays where it is.
function scrollInto(node: Element, scroller: Element | Window, top: number, height: number) {
  const box = node.getBoundingClientRect();
  if (box.top >= top && box.bottom <= top + height) return;

  const above = Math.max(0, (height - box.height) / 2);
  scroller.scrollBy({ top: box.top - top - above, behavior: "instant" });
}

const scrolls = (node: Element) =>
  node.scrollHeight > node.clientHeight && /auto|scroll/.test(getComputedStyle(node).overflowY);

// Brings a node into view in its page. `scrollIntoView` would scroll the canvas
// around the frame too.
export function reveal(node: Element) {
  let above = node.parentElement;

  while (above && above !== document.body) {
    if (scrolls(above)) {
      scrollInto(node, above, above.getBoundingClientRect().top, above.clientHeight);
    }
    above = above.parentElement;
  }

  scrollInto(node, window, 0, innerHeight);
}
