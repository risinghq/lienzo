// The project the playground opens: the sources of the demo shop, as text.
import path from "path-browserify";
import { filesUnder, write } from "./files.ts";

export const ROOT = "/kamata";

const FOLDER = "../../../../packages/demo/";

const texts = import.meta.glob<string>(
  ["../../../../packages/demo/package.json", "../../../../packages/demo/src/**/*.{ts,tsx,css}"],
  { query: "?raw", import: "default", eager: true },
);

// The addresses of the pictures the sources import.
const pictures = import.meta.glob<string>("../../../../packages/demo/src/**/*.webp", {
  query: "?url",
  import: "default",
  eager: true,
});

const relative = <T>(files: Record<string, T>) =>
  new Map(Object.entries(files).map(([file, held]) => [file.slice(FOLDER.length), held]));

// The files of the one commit, by their path in the project.
export const committed = relative(texts);
export const pictureUrls = relative(pictures);

for (const [file, text] of committed) write(path.join(ROOT, file), text);

export const projectFiles = () => filesUnder(ROOT).map((file) => path.relative(ROOT, file));
