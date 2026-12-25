import type { Language } from "../language.ts";
import { defaultImports, elements, strings, styles } from "./elements.ts";

// Pages in `.html` files, which the dev server sends as they are written.
export const html: Language = {
  extensions: [".html"],
  classAttribute: "class",
  elements,
  defaultImports,
  strings,
  styles,
};
