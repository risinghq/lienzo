import type { Language } from "../language.ts";
import { defaultImports, elements, single, strings, styles } from "./elements.ts";

// Astro components in `.astro` files.
export const astro: Language = {
  extensions: [".astro"],
  classAttribute: "class",
  elements,
  defaultImports,
  strings,
  single,
  styles,
};
