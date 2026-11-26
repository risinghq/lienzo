import type { Language } from "../language.ts";
import { defaultImports, elements, styles } from "./elements.ts";

// Svelte components in `.svelte` files.
export const svelte: Language = {
  extensions: [".svelte"],
  classAttribute: "class",
  elements,
  defaultImports,
  styles,
};
