import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import type { Plugin, UserConfig } from "vite";
import solid from "@solidjs/vite-plugin";

const HERE = import.meta.dirname;
const LIENZO = path.resolve(HERE, "../../../packages/lienzo");

const here = (file: string) => path.join(HERE, file);

// The modules of lienzo that a page cannot run, and what runs in their place.
const SWAPPED = new Map([
  [path.join(LIENZO, "shell/src/server.ts"), here("server/server.ts")],
  [path.join(LIENZO, "src/project/git.ts"), here("server/git.ts")],
  [path.join(LIENZO, "src/project/shelf.ts"), here("server/shelf.ts")],
  [path.join(LIENZO, "src/project/spawn.ts"), here("server/spawn.ts")],
]);

const swapped = (): Plugin => ({
  name: "swapped",
  enforce: "pre",
  async resolveId(source, importer) {
    if (!source.startsWith(".") || !importer) return undefined;

    return SWAPPED.get(path.resolve(path.dirname(importer), source));
  },
});

const alias = {
  "@astrojs/compiler-rs": here("server/absent.ts"),
  "@oxc-parser/binding-wasm32-wasip1": path.join(
    HERE,
    "../node_modules/@oxc-parser/binding-wasm32-wasip1/parser.wasip1-browser.js",
  ),
  "@tailwindcss/node": here("server/tailwind.ts"),
  "@vue/compiler-sfc": here("server/absent.ts"),
  "node:crypto": here("server/node/crypto.ts"),
  "node:fs/promises": here("server/node/fs.ts"),
  "node:os": here("server/node/os.ts"),
  "node:path": path.join(HERE, "../node_modules/path-browserify/index.js"),
  "node:worker_threads": here("server/node/worker.ts"),
  "oxc-resolver": here("server/resolver.ts"),
  "playwright-core": here("server/absent.ts"),
  "svelte/compiler": here("server/absent.ts"),
};

// What the site's build needs to run lienzo in a page.
export const playground: UserConfig = {
  plugins: [swapped(), solid({ exclude: /packages\/demo\// }), tailwindcss()],
  resolve: { alias },
  worker: { format: "es", plugins: () => [swapped()] },
};
