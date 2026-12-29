import { __unstable__loadDesignSystem } from "@tailwindcss/node";
import { parentPort } from "node:worker_threads";
import { REM } from "../source/rem.ts";
import type { Answered, Asked, Indexed, Stylesheet } from "./canonical.ts";

const port = parentPort!;

let design: ReturnType<typeof __unstable__loadDesignSystem>;

port.on("message", async (data: Stylesheet | Asked) => {
  if ("source" in data) {
    design = __unstable__loadDesignSystem(data.source, { base: data.base });
    (await design).canonicalizeCandidates(["[padding:0px]"], { rem: REM });
    port.postMessage({ indexed: true } satisfies Indexed);
    return;
  }

  const { id, candidate } = data;
  const [canonical = candidate] = (await design).canonicalizeCandidates([candidate], { rem: REM });
  port.postMessage({ id, canonical } satisfies Answered);
});
