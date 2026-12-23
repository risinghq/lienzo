import { afterAll, beforeAll, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import path from "node:path";
import { run } from "../src/commands/registry.ts";
import { loadProject, type Project } from "../src/project/project.ts";

const root = path.resolve(import.meta.dir, "..", ".tmp", `place-vue-${process.pid}`);
let project: Project;

const FILES = {
  "tsconfig.json": `{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }`,
  "src/ui/Typed.vue": `<script setup lang="ts">
import type { Tone } from "./types";
withDefaults(defineProps<{ mainTitle: string; tone: Tone; size?: number; wide: boolean; items: string[]; open: boolean }>(), {
  wide: true,
});
</script>

<template><article>{{ mainTitle }}<slot name="end" /></article></template>
`,
  "src/ui/types.ts": `export type Tone = "calm" | "loud";\n`,
  "src/ui/Stated.vue": `<script>
export default {
  props: {
    label: { type: String, required: true },
    count: { type: Number, required: true },
    kind: String,
  },
};
</script>

<template><b><slot /></b></template>
`,
  "src/ui/badge/index.vue": `<template><i><slot></slot></i></template>\n`,
  "src/ui/Row.vue": `<script setup lang="ts">
const { book } = defineProps<{ book: { id: string } }>();
</script>

<template><li>{{ book.id }}</li></template>
`,
  "src/ui/Around.vue": `<template><div><page /></div></template>\n`,
  "src/App.vue": `<template><main /></template>\n`,
  "src/layouts/Base.vue": `<template><main /></template>\n`,
  "src/React.tsx": `export const React = () => <i />;\n`,
};

const PAGE = "src/Page.vue";
const TEMPLATE = `<template>
  <main>
    <p>Hi</p>
  </main>
</template>
`;

// Places it after the `<p>`, and returns the file and the line selected in it.
async function place(source: string, tag: string, from: string) {
  await Bun.write(path.join(root, PAGE), source);
  const line = source.split("\n").findIndex((one) => one.includes("<p>")) + 1;
  const at = `${PAGE}:${line}:5`;
  const result = await run(project, "element.insert", { at, tag, from, place: "after" });
  const code = await Bun.file(path.join(root, PAGE)).text();
  const selected = result.ok ? Number((result.data as { at: string }).at.split(":")[1]) : 0;

  return { result, code, selected: code.split("\n")[selected - 1]?.trim() };
}

const withTag = (tag: string) => TEMPLATE.replace("<p>Hi</p>", `<p>Hi</p>\n    ${tag}`);
const register = (rows: string) => Bun.write(path.join(root, ".nuxt/components.d.ts"), rows);

beforeAll(async () => {
  for (const [file, text] of Object.entries(FILES)) await Bun.write(path.join(root, file), text);
  await Bun.write(path.join(root, PAGE), TEMPLATE);
  project = await loadProject(root);
});

afterAll(() => rm(root, { recursive: true, force: true }));

test("component.list names each Vue file that is a part, not what draws pages", async () => {
  const result = await run(project, "component.list", {});

  expect(result).toMatchObject({
    data: [
      { name: "Around", missing: [] },
      { name: "Badge", file: "src/ui/badge/index.vue", missing: [] },
      { name: "Page", missing: [] },
      { name: "React", missing: [] },
      { name: "Row", missing: ["book"] },
      { name: "Stated", missing: [] },
      { name: "Typed", missing: [] },
    ],
  });
});

const TYPED = `<Typed main-title="Main title" tone="calm" :items="[]" :open="false" />`;

test.each([
  [
    "after the script's last import, with the props it requires",
    `<script setup lang='ts'>\n  import { ref } from 'vue'\n\n  const a = ref(0)\n</script>\n\n${TEMPLATE}`,
    "src/ui/Typed.vue",
    `<script setup lang='ts'>\n  import { ref } from 'vue'\n  import Typed from './ui/Typed.vue'\n\n  const a = ref(0)\n</script>\n\n${withTag(TYPED)}`,
    TYPED,
  ],
  [
    "in a script that stands after the template",
    `${TEMPLATE}\n<script setup>\nconst a = 1;\n</script>\n`,
    "src/ui/badge/index.vue",
    `${withTag("<Badge>Badge</Badge>")}\n<script setup>\nimport Badge from "./ui/badge/index.vue";\n\nconst a = 1;\n</script>\n`,
    "<Badge>Badge</Badge>",
  ],
  [
    "in a script it adds, in the component's language",
    TEMPLATE,
    "src/ui/Typed.vue",
    `<script setup lang="ts">\nimport Typed from "./ui/Typed.vue";\n</script>\n\n${withTag(TYPED)}`,
    TYPED,
  ],
  [
    "with the props an options component states",
    `<script setup>\n</script>\n\n${TEMPLATE}`,
    "src/ui/Stated.vue",
    `<script setup>\nimport Stated from "./ui/Stated.vue";\n</script>\n\n${withTag(`<Stated label="Label" :count="0">Stated</Stated>`)}`,
    `<Stated label="Label" :count="0">Stated</Stated>`,
  ],
])("element.insert places a Vue component %s", async (_, source, from, expected, tag) => {
  const { result, code, selected } = await place(source, tag.match(/\w+/)![0], from);

  expect(result).toMatchObject({ ok: true });
  expect(code).toBe(expected);
  expect(selected).toBe(tag);
});

test("element.insert uses the name Nuxt registers, with no import", async () => {
  await register(
    `export const UiBadge: typeof import("../src/ui/badge/index.vue")['default']\nexport const Page: typeof import("../src/Page.vue")['default']\n`,
  );
  const { code } = await place(TEMPLATE, "Badge", "src/ui/badge/index.vue");
  const around = await place(TEMPLATE, "Around", "src/ui/Around.vue");
  await rm(path.join(root, ".nuxt"), { recursive: true });

  expect(code).toBe(withTag("<UiBadge>Badge</UiBadge>"));
  expect(around.result.ok).toBe(false);
  expect(around.code).toBe(TEMPLATE);
});

test.each([
  ["a component of another framework", TEMPLATE, "React", "src/React.tsx"],
  ["one whose props it cannot fill", TEMPLATE, "Row", "src/ui/Row.vue"],
  [
    "one in a file that registers components in its options",
    `<script>\nexport default {};\n</script>\n\n${TEMPLATE}`,
    "Badge",
    "src/ui/badge/index.vue",
  ],
])("element.insert refuses %s in a Vue file", async (_, source, tag, from) => {
  const { result, code } = await place(source, tag, from);

  expect(result.ok).toBe(false);
  expect(code).toBe(source);
});
