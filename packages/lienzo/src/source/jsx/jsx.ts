import type { Language } from "../language.ts";
import { defaultImports, elements, strings } from "./elements.ts";

// JSX in `.jsx` and `.tsx` files, as React and Solid write it.
export const jsx: Language = { extensions: [".jsx", ".tsx"], elements, defaultImports, strings };
