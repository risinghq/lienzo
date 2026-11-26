import { afterAll, beforeAll, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import path from "node:path";
import { run } from "../src/commands/registry.ts";
import { loadProject, type Project } from "../src/project/project.ts";
import { patchArg, storyArgs } from "../src/source/story.ts";

const stories = `import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "./Button.tsx";

const meta = { component: Button } satisfies Meta<typeof Button>;
export default meta;
type Story = StoryObj<typeof meta>;

const shared = { label: "Compartido" };

export const Primary: Story = { args: { label: 'Guardar', size: 2 } };

export const Wide = {
  args: {
    label: "Guardar todo",
    wide: true,
  },
} satisfies Story;

export const Spread: Story = { args: { ...shared, count: shared.label.length } };

export const Computed: Story = { args: shared };

export const Bare: Story = {};
`;

test("reads a story's literal args, and a computed one as null", () => {
  expect(storyArgs(stories, "a.stories.tsx", "Primary")).toEqual([
    { name: "label", value: "Guardar" },
    { name: "size", value: 2 },
  ]);
  expect(storyArgs(stories, "a.stories.tsx", "Spread")).toEqual([{ name: "count", value: null }]);
});

test("a new value replaces the literal and keeps its quote", () => {
  expect(patchArg(stories, "a.stories.tsx", "Primary", "label", "Guardar ya")).toEqual({
    ok: true,
    code: stories.replace("'Guardar'", "'Guardar ya'"),
  });
  expect(patchArg(stories, "a.stories.tsx", "Wide", "wide", false)).toEqual({
    ok: true,
    code: stories.replace("wide: true", "wide: false"),
  });
});

test("a new arg goes last, on its own line when the object has one per line", () => {
  expect(patchArg(stories, "a.stories.tsx", "Primary", "wide", true)).toEqual({
    ok: true,
    code: stories.replace("size: 2 }", "size: 2, wide: true }"),
  });
  expect(patchArg(stories, "a.stories.tsx", "Wide", "size", 3)).toEqual({
    ok: true,
    code: stories.replace("wide: true,\n", "wide: true,\n    size: 3,\n"),
  });

  // Last, so it overrides what the spread carries.
  expect(patchArg(stories, "a.stories.tsx", "Spread", "label", "Propio")).toEqual({
    ok: true,
    code: stories.replace("shared.label.length }", `shared.label.length, label: "Propio" }`),
  });
});

test("a CSF 4 story declared with meta.story takes the same edit", () => {
  const csf4 = `import preview from "../.storybook/preview";
import { Button } from "./Button";

const meta = preview.meta({ component: Button });

export const Primary = meta.story({ args: { label: "Guardar" } });
`;

  expect(storyArgs(csf4, "a.stories.ts", "Primary")).toEqual([{ name: "label", value: "Guardar" }]);
  expect(patchArg(csf4, "a.stories.ts", "Primary", "label", "Listo")).toEqual({
    ok: true,
    code: csf4.replace(`"Guardar"`, `"Listo"`),
  });
});

test("an arg or args the source computes, and a story without args, are refused", () => {
  const refused = (story: string, arg: string) =>
    patchArg(stories, "a.stories.tsx", story, arg, "x");

  expect(refused("Spread", "count")).toEqual({
    ok: false,
    reason: "the arg count of story Spread is computed",
  });
  expect(refused("Computed", "label")).toEqual({
    ok: false,
    reason: "the args of story Computed are computed",
  });
  expect(refused("Bare", "label")).toEqual({ ok: false, reason: "story Bare declares no args" });
  expect(refused("Missing", "label")).toEqual({
    ok: false,
    reason: "a.stories.tsx exports no story Missing declared as an object",
  });
  expect(patchArg(stories, "a.stories.svelte", "Primary", "label", "x")).toEqual({
    ok: false,
    reason: "a.stories.svelte is not a JavaScript or TypeScript stories file",
  });
});

const root = path.resolve(import.meta.dir, "..", ".tmp", `story-${process.pid}`);
let project: Project;

beforeAll(async () => {
  await Bun.write(path.join(root, "src/a.stories.tsx"), stories);
  project = await loadProject(root);
});

afterAll(() => rm(root, { recursive: true, force: true }));

test("args.get and args.set read and write the stories file", async () => {
  const story = { file: "src/a.stories.tsx", export: "Primary" };

  expect(await run(project, "args.set", { ...story, arg: "size", value: "3" })).toEqual({
    ok: true,
    changed: ["src/a.stories.tsx"],
  });
  expect(await run(project, "args.get", story)).toEqual({
    ok: true,
    changed: [],
    data: [
      { name: "label", value: "Guardar" },
      { name: "size", value: 3 },
    ],
  });
});

test("args.set takes only a JSON string, number or boolean", async () => {
  const story = { file: "src/a.stories.tsx", export: "Primary", arg: "label" };

  expect(await run(project, "args.set", { ...story, value: "Listo" })).toEqual({
    ok: false,
    reason: "Listo is not JSON; a string arg needs its quotes",
  });
  expect(await run(project, "args.set", { ...story, value: "null" })).toEqual({
    ok: false,
    reason: "null is not a JSON string, number or boolean",
  });
});
