import { readFileSync } from "node:fs";
import path from "node:path";
import { defineConfig, mergeConfig, type Plugin } from "vite";
import { playground } from "./playground/vite.ts";

const HERE = import.meta.dirname;

const PAGES = [
  "index",
  "canvas",
  "agents",
  "start",
  "playground/index",
  "playground/page",
  "playground/stage",
];

const INCLUDED = /<!-- include (\w+\.html) -->/g;

const included = (_: string, name: string) =>
  readFileSync(path.join(HERE, "src/shared", name), "utf8").trim();

// `/canvas.html` is served as `/canvas`.
const addressOf = (file: string) => file.replace(/(index)?\.html$/, "");

// Puts the parts every page has in their place, and marks the link to the page
// it is on.
const shared = (): Plugin => ({
  name: "shared",
  transformIndexHtml: {
    order: "pre",
    handler: (html, { path: file }) => {
      const link = `<a href="${addressOf(file)}">`;

      return html
        .replace(INCLUDED, included)
        .replace(link, link.replace(">", ' aria-current="page">'));
    },
  },
});

export default defineConfig(
  mergeConfig(playground, {
    plugins: [shared()],
    build: {
      target: "esnext",
      rolldownOptions: { input: PAGES.map((page) => path.join(HERE, `${page}.html`)) },
    },
  }),
);
