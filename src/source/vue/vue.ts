import type { Language } from "../language.ts";
import { defaultImports, elements } from "./elements.ts";

// Vue components in `.vue` files.
export const vue: Language = {
  extensions: [".vue"],
  classAttribute: "class",
  elements,
  defaultImports,
};
