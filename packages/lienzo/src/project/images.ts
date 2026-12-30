import path from "node:path";
import type { ImagesData, ProjectImage } from "../protocol.ts";
import { isSkipped, sourceFiles } from "./files.ts";
import { manifestOf, needsOf } from "./project.ts";

const TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".svg": "image/svg+xml",
};

export const isImage = (file: string) => path.extname(file).toLowerCase() in TYPES;

// The folder whose files the site serves at its root, as the project's
// framework names it.
export const publicFolder = async (root: string) =>
  "@sveltejs/kit" in needsOf(await manifestOf(root)) ? "static" : "public";

// The folder with the most images, where a new one goes too. A project with
// none gets its first where the site serves it.
async function folderFor(root: string, images: ProjectImage[]): Promise<string> {
  const byFolder = Map.groupBy(images, ({ file }) => path.posix.dirname(file));
  const [most] = [...byFolder].toSorted(([, one], [, other]) => other.length - one.length);

  return most?.[0] ?? publicFolder(root);
}

export async function imagesOf(root: string): Promise<ImagesData> {
  const files = (await sourceFiles(root, ...Object.keys(TYPES))).filter(isImage);
  const images = files.map((file) => ({ file, bytes: Bun.file(path.join(root, file)).size }));

  return { images, folder: await folderFor(root, images) };
}

// An image of the project by its path from the root. Undefined for any other
// file, and for one in a folder that holds no source.
export async function imageAt(root: string, file: string): Promise<Blob | undefined> {
  const relative = path.relative(root, path.resolve(root, file));
  const names = relative.split(path.sep);
  if (path.isAbsolute(relative) || names.some(isSkipped) || !isImage(relative)) return undefined;

  const type = TYPES[path.extname(relative).toLowerCase()];
  const image = Bun.file(path.join(root, relative), { type });

  return (await image.exists()) ? image : undefined;
}
