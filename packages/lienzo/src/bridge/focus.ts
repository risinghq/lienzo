const focus = HTMLElement.prototype.focus;

// Gives an element the keyboard, wherever it is.
export const take = (element: HTMLElement) => focus.call(element);

// Keeps a page from taking the keyboard as it loads, out of the field of the
// canvas someone types in. A page that has it moves it as it likes.
export function keepFocusOut() {
  HTMLElement.prototype.focus = function (options) {
    if (document.hasFocus()) focus.call(this, options);
  };
}
