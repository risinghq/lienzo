import type { ImagesData, Result } from "../../../../src/protocol.ts";
import { read, uploadFile, uploadImage } from "../../api.ts";
import { readable } from "../../lib/shrink.ts";
import { urlOf } from "../../server.ts";
import { listed } from "../lib/listed.ts";
import { setNotice } from "../link/notice.ts";

// An image to show, as the image commands take it: a file of the project, or
// the file to write first from what the server keeps as `name`.
export type Picture = { file: string; name?: string };

const SVG = "image/svg+xml";
const KEPT_AS_IT_IS = ["image/png", "image/jpeg", "image/gif", "image/webp"];
const LARGEST = 5 * 1024 * 1024;

export const ACCEPTED = "image/*";

export const pictureUrl = (file: string) => urlOf(`asset/${encodeURIComponent(file)}`);

export const fileName = (file: string) => file.slice(file.lastIndexOf("/") + 1);

export const imagesIn = (data: DataTransfer | null) =>
  [...(data?.files ?? [])].filter(({ type }) => type.startsWith("image/"));

export const listImages = () =>
  listed(read("image.list", {}), (data) => (data as ImagesData).images.map(({ file }) => file));

// A path no image of the project has: `public/hero-2.png` beside `hero.png`.
function freeFile({ images, folder }: ImagesData, original: string, kept: string): string {
  const extension = kept.slice(kept.lastIndexOf("."));
  const stem = original
    .replace(/\.[^.]*$/, "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const taken = new Set(images.map(({ file }) => file.toLowerCase()));
  const start = `${folder === "." ? "" : `${folder}/`}${stem || "image"}`;

  let file = start + extension;
  for (let count = 2; taken.has(file.toLowerCase()); count++)
    file = `${start}-${count}${extension}`;

  return file;
}

async function upload(file: File): Promise<Result> {
  if (file.type === SVG) return uploadFile(file);
  if (KEPT_AS_IT_IS.includes(file.type) && file.size <= LARGEST) return uploadImage(file);

  const drawn = await readable(file);

  return drawn ? uploadImage(drawn) : { ok: false, reason: "the browser cannot draw it" };
}

// Sends a file of the person's to the server, which writes it into the project
// once a command names it.
export async function keep(file: File): Promise<Picture | undefined> {
  const [kept, images] = await Promise.all([upload(file), read("image.list", {})]);
  if (!kept.ok || !images.ok) {
    const { reason } = [kept, images].find((result) => !result.ok) as { reason: string };
    setNotice(`${file.name} was not added: ${reason}`);
    return undefined;
  }

  const { name } = kept.data as { name: string };

  return { file: freeFile(images.data as ImagesData, file.name, name), name };
}
