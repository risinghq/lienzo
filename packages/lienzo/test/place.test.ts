import { afterAll, beforeAll, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import path from "node:path";
import { run } from "../src/commands/registry.ts";
import { loadProject, type Project } from "../src/project/project.ts";

const root = path.resolve(import.meta.dir, "..", ".tmp", `place-${process.pid}`);
let project: Project;

const FILES = {
  "tsconfig.json": `{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }`,
  "src/ui/index.ts": `export { Button } from "./button";\n`,
  "src/ui/button.tsx": `import type { ComponentProps } from "react";
export function Button(props: ComponentProps<"button">) {
  return <button {...props} />;
}
`,
  "src/ui/card.tsx": `import type { ReactNode } from "react";
type Props = {
  title: string;
  tone: "calm" | "loud";
  size?: number;
  wide: boolean;
  href: string;
  items: string[];
  icon: ReactNode;
  onClose: () => void;
};
export const Card = ({ title, wide = true }: Props) => <article data-wide={wide}>{title}</article>;
export function BookRow({ book }: { book: { id: string } }) {
  return <li>{book.id}</li>;
}
export const helper = () => <i />;
`,
  "src/ui/panel.tsx": `const Panel = () => <aside>Panel</aside>;\nexport default Panel;\n`,
  "src/ui/panel.stories.tsx": `export const Open = () => <b />;\n`,
  "src/Shell.tsx": `import { Page } from "./Page";\nexport const Shell = () => <main><Page /></main>;\n`,
  "src/Other.tsx": `import { Button } from "@/ui";\nexport const Other = () => <Button>Go</Button>;\n`,
};

const PAGE = "src/Page.tsx";
const BODY = `export const Page = () => (
  <main>
    <p>Hi</p>
  </main>
);
`;

// Places it after the `<p>`, and returns the file and the line selected in it.
async function place(head: string, tag: string, from: string) {
  await Bun.write(path.join(root, PAGE), head + BODY);
  const line = (head + BODY).split("\n").findIndex((one) => one.includes("<p>")) + 1;
  const at = `${PAGE}:${line}:5`;
  const result = await run(project, "element.insert", { at, tag, from, place: "after" });
  const code = await Bun.file(path.join(root, PAGE)).text();
  const selected = result.ok ? Number((result.data as { at: string }).at.split(":")[1]) : 0;

  return { result, code, selected: code.split("\n")[selected - 1]?.trim() };
}

const withTag = (tag: string) => BODY.replace("<p>Hi</p>", `<p>Hi</p>\n    ${tag}`);

beforeAll(async () => {
  for (const [file, text] of Object.entries(FILES)) await Bun.write(path.join(root, file), text);
  await Bun.write(path.join(root, PAGE), BODY);
  project = await loadProject(root);
});

afterAll(() => rm(root, { recursive: true, force: true }));

test("component.list names what the project exports and what keeps one out", async () => {
  const result = await run(project, "component.list", {});

  expect(result).toMatchObject({
    data: [
      { name: "BookRow", file: "src/ui/card.tsx", missing: ["book"] },
      { name: "Button", file: "src/ui/button.tsx", missing: [] },
      { name: "Card", file: "src/ui/card.tsx", missing: [] },
      { name: "Other", file: "src/Other.tsx", missing: [] },
      { name: "Page", file: PAGE, missing: [] },
      { name: "Panel", file: "src/ui/panel.tsx", missing: [] },
      { name: "Shell", file: "src/Shell.tsx", missing: [] },
    ],
  });
});

const CARD = `<Card title="Title" tone="calm" href="#" items={[]} icon={null} onClose={() => {}} />`;

test.each([
  [
    "through the barrel others use, after a directive",
    `"use client";\n\n`,
    ["Button", "src/ui/button.tsx"],
    `"use client";\n\nimport { Button } from "@/ui";\n\n`,
    "<Button>Button</Button>",
  ],
  [
    "by the name the file already gives it",
    `import { Button as Press } from "./ui/button";\n`,
    ["Button", "src/ui/button.tsx"],
    `import { Button as Press } from "./ui/button";\n`,
    "<Press>Button</Press>",
  ],
  [
    "beside another from its file, with the props it requires",
    `import { helper } from './ui/card'\n`,
    ["Card", "src/ui/card.tsx"],
    `import { helper, Card } from './ui/card'\n`,
    CARD,
  ],
  [
    "as a default, in the style of the file",
    `import { helper } from './ui/card'\n`,
    ["Panel", "src/ui/panel.tsx"],
    `import { helper } from './ui/card'\nimport Panel from './ui/panel'\n`,
    "<Panel />",
  ],
] as const)("a component is imported %s", async (_name, head, [tag, from], imports, written) => {
  const { result, code, selected } = await place(head, tag, from);

  expect(result).toMatchObject({ ok: true });
  expect(code).toBe(imports + withTag(written));
  expect(selected).toBe(written);
});

test.each([
  ["whose props only code can give", "", ["BookRow", "src/ui/card.tsx"], "BookRow needs book"],
  ["that draws this file", "", ["Shell", "src/Shell.tsx"], "Shell draws what src/Page.tsx holds"],
  ["the file does not export", "", ["Nope", "src/ui/card.tsx"], "src/ui/card.tsx exports no"],
  [
    "whose name is taken",
    `const Card = 1;\n`,
    ["Card", "src/ui/card.tsx"],
    "src/Page.tsx already uses the name Card",
  ],
] as const)("a component is refused %s", async (_name, head, [tag, from], reason) => {
  const { result, code } = await place(head, tag, from);

  expect(result).toMatchObject({ ok: false, reason: expect.stringContaining(reason) });
  expect(code).toBe(head + BODY);
});

test("element.openings leaves out the places a new element cannot go", async () => {
  await Bun.write(path.join(root, PAGE), BODY);
  const result = await run(project, "element.openings", { file: PAGE });

  expect(result).toMatchObject({
    data: { beside: [`${PAGE}:3:5`], inside: [`${PAGE}:2:3`, `${PAGE}:3:5`] },
  });
});
