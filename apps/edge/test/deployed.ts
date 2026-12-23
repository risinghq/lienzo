import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import config from "../wrangler.jsonc";

// A page embeds the source of a function, as wrangler bundles it. That source
// must not name a helper of the bundle, which the browser does not have, so
// this reads it from a bundle made with the Worker's own settings.
export async function deployed<T>(file: string, name: string): Promise<T> {
  const folder = await mkdtemp(join(tmpdir(), "lienzo-edge-"));

  try {
    const { compatibility_date, keep_names } = config as Record<string, unknown>;
    const source = JSON.stringify(join(import.meta.dir, "../src", file));

    await Bun.write(
      join(folder, "probe.ts"),
      `import { ${name} } from ${source};\nexport default { fetch: () => new Response(String(${name})) };\nexport const source = String(${name});\n`,
    );
    await Bun.write(
      join(folder, "wrangler.json"),
      JSON.stringify({ name: "probe", main: "probe.ts", compatibility_date, keep_names }),
    );
    await Bun.$`bunx wrangler deploy --dry-run --outdir ${folder}/out --config ${folder}/wrangler.json`
      .cwd(join(import.meta.dir, ".."))
      .env({ ...process.env, WRANGLER_SEND_METRICS: "false" })
      .quiet();
    const { source: bundled } = await import(join(folder, "out/probe.js"));

    // On its own in a module, as it is alone in the page.
    await Bun.write(join(folder, "page.js"), `export default ${bundled}`);

    return (await import(join(folder, "page.js"))).default;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
