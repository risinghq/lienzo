import { afterAll, beforeAll, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import path from "node:path";
import { run } from "../src/commands/registry.ts";
import { loadProject, type Project } from "../src/project/project.ts";

const root = path.resolve(import.meta.dir, "..", ".tmp", `installed-${process.pid}`);
let project: Project;

const PAGE = "src/Page.tsx";
const BODY = `export const Page = () => (
  <main>
    <p>Hi</p>
  </main>
);
`;

const kit = {
  name: "@acme/kit",
  exports: { ".": "./src/index.ts", "./react/*": "./src/react/*.tsx", "./vue/*": "./src/vue/*.ts" },
  "web-types": "./web-types.json",
  peerDependencies: { react: "*", vue: "*", "chart-lib": "*" },
};

const webTypes = {
  contributions: {
    html: {
      attributes: [
        {
          name: "data-enter",
          description: "The entrance it plays.",
          values: [{ name: "fade" }, { name: "rise" }],
        },
        { name: "data-note", description: "Takes any text." },
      ],
    },
  },
};

const FILES = {
  "package.json": JSON.stringify({
    dependencies: { react: "*", "@acme/kit": "*", typed: "*", "date-lib": "*", "vue-only": "*" },
  }),
  [PAGE]: BODY,

  "node_modules/@acme/kit/package.json": JSON.stringify(kit),
  "node_modules/@acme/kit/web-types.json": JSON.stringify(webTypes),
  "node_modules/@acme/kit/src/index.ts": `export { Button } from "./react/button.tsx";\nexport { default as Old } from "./vue/Old.vue";\n`,
  "node_modules/@acme/kit/src/react/button.tsx": `import type { ReactNode } from "react";
export type ButtonProps = { variant?: "primary" | "ghost"; children?: ReactNode };
export function Button({ variant = "primary", children }: ButtonProps) {
  return <button data-variant={variant}>{children}</button>;
}
`,
  "node_modules/@acme/kit/src/react/chart.tsx": `import { draw } from "chart-lib";
export const Chart = () => <figure ref={draw} />;
`,
  "node_modules/@acme/kit/src/vue/old.ts": `export { default as Old } from "./Old.vue";\n`,
  "node_modules/@acme/kit/src/vue/Old.vue": `<template><b>Old</b></template>\n`,

  "node_modules/typed/package.json": JSON.stringify({
    exports: { ".": { types: "./index.d.ts", default: "./index.js" } },
    peerDependencies: { react: "*" },
  }),
  "node_modules/typed/index.js": `export const Badge = (props) => props.label;\n`,
  "node_modules/typed/index.d.ts": `import type { ReactElement } from "react";
export declare function Badge(props: { label: string; tone?: "calm" | "loud" }): ReactElement;
export declare function format(value: string): string;
`,

  "node_modules/date-lib/package.json": `{ "main": "index.js" }`,
  "node_modules/date-lib/index.js": `export const Today = () => null;\n`,
  "node_modules/vue-only/package.json": JSON.stringify({ peerDependencies: { vue: "*" } }),
};

const write = (file: string, text: string) => Bun.write(path.join(root, file), text);
const page = () => Bun.file(path.join(root, PAGE)).text();

const BUTTON = `import { Button } from "@acme/kit/react/button";\n\n${BODY.replace(
  "<p>Hi</p>",
  `<Button variant="ghost">Go</Button>`,
)}`;

beforeAll(async () => {
  for (const [file, text] of Object.entries(FILES)) await write(file, text);
  project = await loadProject(root);
});

afterAll(() => rm(root, { recursive: true, force: true }));

test("component.installed lists what the project's framework can draw, once each", async () => {
  const listed = await run(project, "component.installed", {});

  expect(listed).toEqual({
    ok: true,
    changed: [],
    data: [
      {
        name: "Button",
        package: "@acme/kit",
        from: "@acme/kit/react/button",
        family: "jsx",
        missing: [],
        absent: [],
      },
      {
        name: "Chart",
        package: "@acme/kit",
        from: "@acme/kit/react/chart",
        family: "jsx",
        missing: [],
        absent: ["chart-lib"],
      },
      { name: "Badge", package: "typed", from: "typed", family: "jsx", missing: [], absent: [] },
    ],
  });
});

test.each([
  ["Button", "@acme/kit/react/button", "<Button>Button</Button>"],
  ["Badge", "typed", `<Badge label="Label" />`],
])("element.insert places %s and imports it from its package", async (tag, from, written) => {
  await write(PAGE, BODY);
  const at = `${PAGE}:3:5`;

  expect(await run(project, "element.insert", { at, tag, from, place: "after" })).toMatchObject({
    ok: true,
  });
  expect(await page()).toBe(
    `import { ${tag} } from "${from}";\n\n${BODY.replace("<p>Hi</p>", `<p>Hi</p>\n    ${written}`)}`,
  );
});

test("component.get reads the props of a package's component", async () => {
  await write(PAGE, BUTTON);

  expect(await run(project, "component.get", { at: `${PAGE}:5:5` })).toMatchObject({
    ok: true,
    data: {
      name: "Button",
      file: null,
      props: [{ name: "variant", kind: ["primary", "ghost"], state: "stated", value: "ghost" }],
    },
  });
});

test("prop.list tells the attributes a package adds, and prop.set writes one or takes it out", async () => {
  await write(PAGE, BODY);
  const at = `${PAGE}:3:5`;
  const listed = async () => {
    const result = await run(project, "prop.list", { at });

    return result.ok ? result.data : result.reason;
  };
  const enter = {
    package: "@acme/kit",
    name: "data-enter",
    does: "The entrance it plays.",
    kind: ["fade", "rise"],
    fallback: null,
  };

  expect(await listed()).toEqual([{ ...enter, state: "absent", value: null }]);

  await run(project, "prop.set", { at, name: "data-enter", value: "rise" });
  expect(await page()).toContain(`<p data-enter="rise">Hi</p>`);
  expect(await listed()).toEqual([{ ...enter, state: "stated", value: "rise" }]);

  await run(project, "prop.set", { at, name: "data-enter" });
  expect(await page()).toBe(BODY);
});
