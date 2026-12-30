import { expect, test } from "bun:test";
import { detect, folders } from "../src/project/detect.ts";
import { routesOf } from "../src/project/routes.ts";

const manifest = (needs: string[], scripts: Record<string, string> = {}) =>
  JSON.stringify({ scripts, dependencies: Object.fromEntries(needs.map((name) => [name, "1"])) });

const repo = (files: Record<string, string>) => ({
  paths: Object.keys(files),
  read: async (file: string) => files[file],
});

test("detect reads the stack, manager, commands and pages of the project in a folder", async () => {
  const cases: {
    name: string;
    files: Record<string, string>;
    root: string;
    expected: unknown;
  }[] = [
    {
      name: "a Vite app has one home frame and its manager comes from the lockfile",
      files: { "package.json": manifest(["vite"]), "index.html": "", "pnpm-lock.yaml": "" },
      root: "",
      expected: { stack: "vite", manager: "pnpm", output: "dist", frames: ["home:/"] },
    },
    {
      name: "a Next app lists its static pages and skips parameters, groups and api routes",
      files: {
        "package.json": manifest(["next", "react"]),
        "src/app/page.tsx": "",
        "src/app/about/page.tsx": "",
        "src/app/(shop)/cart/page.tsx": "",
        "src/app/blog/[slug]/page.tsx": "",
        "src/app/api/hook/page.tsx": "",
        "src/pages/_app.tsx": "",
      },
      root: "",
      expected: {
        stack: "next",
        manager: undefined,
        output: "out",
        frames: ["home:/", "about:/about", "cart:/cart"],
      },
    },
    {
      name: "an Astro app in a folder finds its pages and the lockfile at the top",
      files: {
        "bun.lock": "",
        "web/package.json": manifest(["astro"]),
        "web/src/pages/index.astro": "",
        "web/src/pages/docs/index.md": "",
        "web/src/pages/docs/start.mdx": "",
      },
      root: "web",
      expected: {
        stack: "astro",
        manager: "bun",
        output: "dist",
        frames: ["home:/", "docs:/docs", "docs-start:/docs/start"],
      },
    },
    {
      name: "an Astro app that serves only slashed addresses gets slashed frames",
      files: {
        "package.json": manifest(["astro"]),
        "astro.config.mjs": `export default defineConfig({ trailingSlash: "always" });`,
        "src/pages/index.astro": "",
        "src/pages/docs/start.md": "",
      },
      root: "",
      expected: {
        stack: "astro",
        manager: undefined,
        output: "dist",
        frames: ["home:/", "docs-start:/docs/start/"],
      },
    },
    {
      name: "an Astro app whose slash setting is commented out keeps plain frames",
      files: {
        "package.json": manifest(["astro"]),
        "astro.config.mjs": `export default defineConfig({\n  // trailingSlash: "always",\n});`,
        "src/pages/about.astro": "",
      },
      root: "",
      expected: {
        stack: "astro",
        manager: undefined,
        output: "dist",
        frames: ["about:/about"],
      },
    },
    {
      name: "a Nuxt app builds with generate when it has the script",
      files: { "package.json": manifest(["nuxt"], { generate: "nuxt generate" }), "app.vue": "" },
      root: "",
      expected: { stack: "nuxt", manager: undefined, output: ".output/public", frames: ["home:/"] },
    },
  ];

  for (const { name, files, root, expected } of cases) {
    const { paths, read } = repo(files);
    const found = await detect(root, paths, read);
    const got = found && {
      stack: found.stack,
      manager: found.manager,
      output: found.config.output,
      frames: found.config.frames.map((frame) => `${frame.id}:${frame.path}`),
    };
    expect({ name, got }).toEqual({ name, got: expected });
  }
});

test("routesOf keeps a page's parameters and leaves out files that are no page", async () => {
  const { paths, read } = repo({
    "app/page.tsx": "",
    "app/house/[id]/page.tsx": "",
    "app/docs/[[...parts]]/page.tsx": "",
    "app/about_us/page.tsx": "",
    "app/_parts/page.tsx": "",
    "app/@modal/login/page.tsx": "",
    "app/feed/(.)photo/page.tsx": "",
    "app/house/[id]/layout.tsx": "",
    "pages/404.tsx": "",
    "pages/api/hook.ts": "",
  });

  expect(await routesOf("next", "", paths, read)).toEqual([
    { path: "/", file: "app/page.tsx" },
    { path: "/about_us", file: "app/about_us/page.tsx" },
    { path: "/docs", file: "app/docs/[[...parts]]/page.tsx" },
    { path: "/house/[id]", file: "app/house/[id]/page.tsx" },
  ]);
});

test("a folder with no known stack, or a manifest that is not JSON, detects nothing", async () => {
  const { paths, read } = repo({ "package.json": manifest(["left-pad"]), "bad/package.json": "{" });

  expect(await detect("", paths, read)).toBeUndefined();
  expect(await detect("bad", paths, read)).toBeUndefined();
  expect(await detect("missing", paths, read)).toBeUndefined();
});

test("folders lists the projects of a repository, shallowest first, never one under node_modules", async () => {
  const { paths, read } = repo({
    "package.json": manifest([]),
    "apps/site/package.json": manifest(["astro"]),
    "apps/site/src/pages/index.astro": "",
    "apps/site/node_modules/vite/package.json": manifest(["vite"]),
    "tools/package.json": manifest(["vite"]),
    "tools/index.html": "",
    "deep/er/app/package.json": manifest(["next"]),
    "deep/er/app/app/page.tsx": "",
    // Depends on every stack for its fixtures, and is an app of none.
    "pkg/package.json": manifest(["nuxt", "next", "astro", "vite"]),
    "pkg/fixture/nuxt/nuxt.config.ts": "",
    "pkg/shell/index.html": "",
  });

  expect(await folders(paths, read)).toEqual(["tools", "apps/site", "deep/er/app"]);
});
