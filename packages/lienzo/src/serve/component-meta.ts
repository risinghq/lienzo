import type { Plugin } from "vite";

const READER = "vite-plugin-nuxt-component-meta";

// Nuxt Content and Nuxt Studio keep a file with every component's props. On an
// edit their plugin reads the component again with TypeScript, and Vite holds
// the update until it ends, which takes seconds. The file has a hash of each
// component, so the next start reads the ones that changed.
export function componentMeta(): Plugin {
  return {
    name: "lienzo:component-meta",
    apply: "serve",

    configResolved({ plugins }) {
      for (const plugin of plugins) {
        if (plugin.name === READER) delete plugin.handleHotUpdate;
      }
    },
  };
}
