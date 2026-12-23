import type { Language } from "../language.ts";
import { defaultImports, elements, single, strings, styles } from "./elements.ts";

// Vue components in `.vue` files.
export const vue: Language = {
  extensions: [".vue"],
  classAttribute: "class",
  elements,
  defaultImports,
  strings,
  single,
  styles,
};
