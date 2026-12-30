import path from "node:path";

// Git and the package manager own what is in these.
const NOT_SOURCE = new Set([".git", "node_modules"]);

// The path from the root, or undefined when it is not one a copy may take.
export function pathIn(root: string, file: string): string | undefined {
  const relative = path.relative(root, path.resolve(root, file)).split(path.sep).join("/");
  const names = relative.split("/");
  const isInside = relative !== "" && names[0] !== ".." && !path.isAbsolute(relative);

  return isInside && !names.some((name) => NOT_SOURCE.has(name)) ? relative : undefined;
}

export function extensionOf(name: string): string {
  const extension = path.extname(name).toLowerCase();

  return extension === ".jpeg" ? ".jpg" : extension;
}
