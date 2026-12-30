import type { Plugin } from "vite";
import { SOLID_DRAWN, TAGS } from "../protocol.ts";

const RUNTIME = "@solidjs/web";
const OURS = "\0lienzo:solid-web";

// Solid's runtime, which also keeps what each component tag of the project
// returned. While developing, Solid's compiler says where the tag stands in the
// code it compiled. `order` is counted before the component runs, so that what
// it draws comes after it.
const CODE = `
import * as solid from "solid-js";
import * as web from "${RUNTIME}";

const all = (globalThis[Symbol.for("${SOLID_DRAWN}")] ??= new Set());
const flow = new Set([...Object.values(solid), ...Object.values(web)]);
let count = 0;

export * from "${RUNTIME}";

function addressOf(loc) {
  const [, file, place] = /^(.*):(\\d+:\\d+)$/.exec(loc ?? "") ?? [];

  return globalThis[Symbol.for("${TAGS}")]?.[file]?.[place];
}

export function createComponent(component, props, name, loc) {
  const order = count++;
  const value = web.createComponent(component, props, name, loc);

  const at = addressOf(loc);
  if (at && solid.getOwner()) {
    const read = (held) => solid.untrack(held);
    const drawn = { at, order, value, read, isFlow: flow.has(component) };
    all.add(drawn);
    solid.onCleanup(() => all.delete(drawn));
  }

  return value;
}
`;

export function solid(): Plugin {
  return {
    name: "lienzo:solid",
    apply: "serve",
    enforce: "pre",

    resolveId(id, importer) {
      if (id !== RUNTIME || importer === OURS) return undefined;
      if (importer === undefined || importer.includes("/node_modules/")) return undefined;

      return this.environment.config.consumer === "client" ? OURS : undefined;
    },

    load: (id) => (id === OURS ? CODE : undefined),
  };
}
