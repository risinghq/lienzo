import { afterAll, beforeAll, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import path from "node:path";
import { run } from "../src/commands/registry.ts";
import { loadProject, type Project } from "../src/project/project.ts";
import type { ComponentData } from "../src/protocol.ts";

const root = path.resolve(import.meta.dir, "..", ".tmp", `component-${process.pid}`);
let project: Project;

const FILES = {
  "tsconfig.json": `{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }`,
  "src/ui/index.ts": `export * from "./button.tsx";\nexport { default as Panel } from "./panel.tsx";\n`,
  "src/ui/button.tsx": `import { cva, type VariantProps } from "class-variance-authority";
import { forwardRef, type ComponentProps } from "react";
import type { Shared } from "./shared.ts";

const button = cva("rounded", {
  variants: {
    variant: { primary: "bg-black", ghost: "bg-none" },
    wide: { true: "w-full" },
  },
  defaultVariants: { variant: "primary" },
});

type Props = ComponentProps<"button"> & VariantProps<typeof button> & Omit<Shared, "hidden">;

export const Button = forwardRef<HTMLButtonElement, Props>((props, ref) => (
  <button ref={ref} {...props} />
));
`,
  "src/ui/shared.ts": `export type Size = "sm" | "lg";
export interface Shared {
  size?: Size;
  columns?: 1 | 2;
  hidden?: boolean;
  label: string | undefined;
  children?: string;
  onPress?: () => void;
}
`,
  "src/ui/panel.tsx": `export default function Panel({ title = "Sin título", depth = 2 }) {
  return <section data-depth={depth}>{title}</section>;
}
`,
};

const page = (tag: string) =>
  `import { Button, Panel } from "@/ui";\nexport const A = () => ${tag};\n`;
const AT = "src/A.tsx:2:24";

const write = (tag: string) => Bun.write(path.join(root, "src/A.tsx"), page(tag));
const written = async () => (await Bun.file(path.join(root, "src/A.tsx")).text()).split("\n")[1];
const get = async () => {
  const result = await run(project, "component.get", { at: AT });
  if (!result.ok) throw new Error(result.reason);

  return result.data as ComponentData;
};

beforeAll(async () => {
  for (const [file, text] of Object.entries(FILES)) await Bun.write(path.join(root, file), text);
  project = await loadProject(root);
});

afterAll(() => rm(root, { recursive: true, force: true }));

test("props come from cva variants and types, through a path alias and a barrel file", async () => {
  await write(`<Button variant="ghost" columns={2} onPress={go} id="x">Ir</Button>`);

  expect(await get()).toEqual({
    name: "Button",
    file: "src/ui/button.tsx",
    props: [
      {
        name: "variant",
        kind: ["primary", "ghost"],
        state: "stated",
        value: "ghost",
        fallback: "primary",
      },
      { name: "wide", kind: "boolean", state: "absent", value: null, fallback: null },
      { name: "size", kind: ["sm", "lg"], state: "absent", value: null, fallback: null },
      { name: "columns", kind: [1, 2], state: "stated", value: 2, fallback: null },
      { name: "label", kind: "string", state: "absent", value: null, fallback: null },
      { name: "onPress", kind: null, state: "computed", value: null, fallback: null },
      { name: "id", kind: "string", state: "stated", value: "x", fallback: null },
    ],
  });
});

test("an untyped component's props come from the values it falls back to", async () => {
  await write(`<Panel />`);

  expect((await get()).props).toMatchObject([
    { name: "title", kind: "string", fallback: "Sin título" },
    { name: "depth", kind: "number", fallback: 2 },
  ]);
});

test("component.set writes each kind of value, and takes a prop out", async () => {
  await write(`<Button {...rest}>Ir</Button>`);
  const set = async (name: string, value?: string) => {
    const result = await run(project, "component.set", { at: AT, name, ...(value && { value }) });
    expect(result).toMatchObject({ ok: true });

    return written();
  };
  const tag = (props: string) => `export const A = () => <Button {...rest}${props}>Ir</Button>;`;

  expect(await set("size", `"lg"`)).toBe(tag(` size="lg"`));
  expect(await set("size", `"sm"`)).toBe(tag(` size="sm"`));
  expect(await set("wide", "true")).toBe(tag(` size="sm" wide`));
  expect(await set("columns", "2")).toBe(tag(` size="sm" wide columns={2}`));
  expect(await set("wide", "false")).toBe(tag(` size="sm" wide={false} columns={2}`));
  expect(await set("wide")).toBe(tag(` size="sm" columns={2}`));
  expect(await set("size", `"a \\"b\\""`)).toBe(tag(` size={"a \\"b\\""} columns={2}`));
});

test("a computed prop, an element and a file changed since are refused", async () => {
  const set = (params: Record<string, string>) =>
    run(project, "component.set", { at: AT, name: "size", value: `"lg"`, ...params });

  await write(`<Button size={size} />`);
  expect(await set({})).toEqual({
    ok: false,
    reason: "size of <Button> is computed, not a literal",
  });
  expect(await set({ version: "00000000" })).toEqual({
    ok: false,
    reason: "src/A.tsx changed since the page drew this component",
  });

  await write(`<button />`);
  expect(await set({})).toEqual({
    ok: false,
    reason: "<button> is an element, not a component",
  });
});
