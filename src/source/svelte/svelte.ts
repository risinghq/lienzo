import type { Language } from "../language.ts";
import { defaultImports, elements } from "./elements.ts";

// Svelte components in `.svelte` files.
export const svelte: Language = { extensions: [".svelte"], elements, defaultImports };
