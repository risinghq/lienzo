import path from "node:path";

const ENTRY = path.join(import.meta.dir, "page.ts");

let bundled: Promise<string> | undefined;

// The bridge as one script that runs in any page: its source, bundled once.
// `canvas` is the origin the page takes its messages from, when it is not the
// page's own.
export async function bridgeScript(canvas?: string): Promise<string> {
  bundled ??= Bun.build({ entrypoints: [ENTRY], target: "browser", format: "iife" }).then(
    async ({ outputs, success, logs }) => {
      if (!success || !outputs[0]) throw new Error(`the bridge did not bundle: ${logs.join("\n")}`);

      return outputs[0].text();
    },
  );

  const code = await bundled;

  return canvas === undefined
    ? code
    : `globalThis.__lienzoCanvas=${JSON.stringify(canvas)};\n${code}`;
}
