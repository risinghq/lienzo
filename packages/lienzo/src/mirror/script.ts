import path from "node:path";

const ENTRY = path.join(import.meta.dir, "entry.ts");

let bundled: Promise<string> | undefined;

export function observerScript(): Promise<string> {
  bundled ??= Bun.build({ entrypoints: [ENTRY], target: "browser", format: "iife" }).then(
    async ({ outputs, success, logs }) => {
      if (!success || !outputs[0])
        throw new Error(`the observer did not bundle: ${logs.join("\n")}`);

      return outputs[0].text();
    },
  );

  return bundled;
}
