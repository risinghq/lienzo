import { afterAll, beforeAll, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import path from "node:path";
import { run } from "../src/commands/registry.ts";
import { loadProject, type Project } from "../src/project/project.ts";

const root = path.resolve(import.meta.dir, "..", ".tmp", `place-svelte-${process.pid}`);
let project: Project;

const FILES = {
  "tsconfig.json": `{ "compilerOptions": { "paths": { "$lib/*": ["./src/*"] } } }`,
  "src/ui/Runes.svelte": `<script module lang="ts">
  export type Tone = "calm" | "loud";
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  type Props = { title: string; tone: Tone; wide: boolean; items: string[]; onpick: () => void; children: Snippet };
  let { title, tone, wide = true, items, onpick, children }: Props = $props();
</script>

<article>{title}{@render children()}</article>
`,
  "src/ui/Legacy.svelte": `<script lang="ts">
  export let label: string;
  export let count: number = 1;
</script>

<b>{label}<slot name="end" /></b>
`,
  "src/ui/badge/badge.svelte": `<i><slot /></i>\n`,
  "src/ui/badge/index.ts": `import Root from "./badge.svelte";\nexport { Root, Root as Badge };\n`,
  "src/ui/Row.svelte": `<script lang="ts">
  import type { Snippet } from "svelte";
  let { head }: { head: Snippet } = $props();
</script>

{@render head()}
`,
  "src/ui/Around.svelte": `<script>\n  import Page from "../Page.svelte";\n</script>\n\n<Page />\n`,
  "src/Other.svelte": `<script>\n  import { Badge } from "$lib/ui/badge";\n</script>\n\n<Badge>Go</Badge>\n`,
  "src/routes/+page.svelte": `<main></main>\n`,
};

const PAGE = "src/Page.svelte";
const MARKUP = `<main>
  <p>Hi</p>
</main>
`;

// Places it after the `<p>`, and returns the file and the line selected in it.
async function place(source: string, tag: string, from: string) {
  await Bun.write(path.join(root, PAGE), source);
  const line = source.split("\n").findIndex((one) => one.includes("<p>")) + 1;
  const at = `${PAGE}:${line}:3`;
  const result = await run(project, "element.insert", { at, tag, from, place: "after" });
  const code = await Bun.file(path.join(root, PAGE)).text();
  const selected = result.ok ? Number((result.data as { at: string }).at.split(":")[1]) : 0;

  return { result, code, selected: code.split("\n")[selected - 1]?.trim() };
}

const withTag = (tag: string) => MARKUP.replace("<p>Hi</p>", `<p>Hi</p>\n  ${tag}`);

beforeAll(async () => {
  for (const [file, text] of Object.entries(FILES)) await Bun.write(path.join(root, file), text);
  await Bun.write(path.join(root, PAGE), MARKUP);
  project = await loadProject(root);
});

afterAll(() => rm(root, { recursive: true, force: true }));

test("component.list names each Svelte file that is a part, not a route's", async () => {
  const result = await run(project, "component.list", {});

  expect(result).toMatchObject({
    data: [
      { name: "Around", missing: [] },
      { name: "Badge", file: "src/ui/badge/badge.svelte", missing: [] },
      { name: "Legacy", missing: [] },
      { name: "Other", missing: [] },
      { name: "Page", missing: [] },
      { name: "Row", missing: ["head"] },
      { name: "Runes", missing: [] },
    ],
  });
});

const RUNES = `<Runes title="Title" tone="calm" items={[]} onpick={() => {}}>Runes</Runes>`;

test.each([
  [
    "in the instance script, with the props its runes require",
    `<script module>\n  export const a = 1;\n</script>\n\n<script>\n  let b = 2;\n</script>\n\n${MARKUP}`,
    "src/ui/Runes.svelte",
    `<script module>\n  export const a = 1;\n</script>\n\n<script>\n  import Runes from "$lib/ui/Runes.svelte";\n\n  let b = 2;\n</script>\n\n${withTag(RUNES)}`,
    RUNES,
  ],
  [
    "in a script it adds, with the props it exports",
    MARKUP,
    "src/ui/Legacy.svelte",
    `<script lang="ts">\nimport Legacy from "$lib/ui/Legacy.svelte";\n</script>\n\n${withTag(`<Legacy label="Label" />`)}`,
    `<Legacy label="Label" />`,
  ],
  [
    "through the barrel others use",
    `<script>\n  import { onMount } from "svelte";\n</script>\n\n${MARKUP}`,
    "src/ui/badge/badge.svelte",
    `<script>\n  import { onMount } from "svelte";\n  import { Badge } from "$lib/ui/badge";\n</script>\n\n${withTag("<Badge>Badge</Badge>")}`,
    "<Badge>Badge</Badge>",
  ],
])("element.insert places a Svelte component %s", async (_, source, from, expected, tag) => {
  const { result, code, selected } = await place(source, tag.match(/\w+/)![0], from);

  expect(result).toMatchObject({ ok: true });
  expect(code).toBe(expected);
  expect(selected).toBe(tag);
});

test.each([
  ["Row", "src/ui/Row.svelte"],
  ["Around", "src/ui/Around.svelte"],
])("element.insert refuses %s, which cannot draw there", async (tag, from) => {
  const { result, code } = await place(MARKUP, tag, from);

  expect(result.ok).toBe(false);
  expect(code).toBe(MARKUP);
});
