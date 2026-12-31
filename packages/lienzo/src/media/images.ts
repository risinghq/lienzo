import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { attachedNames } from "../project/notes.ts";
import type { Project } from "../project/project.ts";
import type { NoteMessage } from "../protocol.ts";
import { dropDrafts } from "./drafts.ts";
import { pictureFile, picturesFolder } from "./pictures.ts";

// Text and images as MCP and the Agent Client Protocol both carry them.
export type Image = { mimeType: string; data: string };
export type Block = { type: "text"; text: string } | ({ type: "image" } & Image);

export const LARGEST_MB = 5;

// How many of a thread's images an agent gets, the newest ones.
const SHOWN = 8;

const NAME = /^image-[0-9a-f]{32}\.(png|jpg|gif|webp)$/;

// The formats every agent's model reads, by how a file of each begins.
const FORMATS: [extension: string, start: RegExp][] = [
  ["png", /^\x89PNG\r\n\x1a\n/],
  ["jpg", /^\xff\xd8\xff/],
  ["gif", /^GIF8[79]a/],
  ["webp", /^RIFF[^]{4}WEBP/],
];

function extensionOf(bytes: Buffer): string | undefined {
  const start = bytes.toString("latin1", 0, 12);

  return FORMATS.find(([, begins]) => begins.test(start))?.[0];
}

// Keeps an image for a message to name, and returns its name. Undefined when
// the bytes are not an image that agents read.
export async function keepImage(project: Project, bytes: Buffer): Promise<string | undefined> {
  const extension = extensionOf(bytes);
  if (!extension) return undefined;

  const digest = createHash("sha256").update(bytes).digest("hex").slice(0, 32);
  const name = `image-${digest}.${extension}`;
  const folder = picturesFolder(project);
  await mkdir(folder, { recursive: true });
  await Bun.write(path.join(folder, name), bytes);
  const attached = await attachedNames(project);
  await dropDrafts(folder, (one) => NAME.test(one) && !attached.has(one));

  return name;
}

// Whether a message can name this image. A picture lienzo drew is not one.
export async function isKept(project: Project, name: string): Promise<boolean> {
  return NAME.test(name) && (await pictureFile(project, name)) !== undefined;
}

export async function imageFrom(content: Blob): Promise<Image> {
  const data = Buffer.from(await content.arrayBuffer()).toString("base64");

  return { mimeType: content.type, data };
}

// An image that a note of this machine's project names.
export async function imageIn(project: Project, name: string): Promise<Image | undefined> {
  const file = await pictureFile(project, name);

  return file === undefined ? undefined : imageFrom(Bun.file(file));
}

// The images of a thread, each after its name, for the agent that works on the
// note. The thread can come from another machine's canvas, so only the name of
// an image is read.
export async function attachedTo(
  thread: NoteMessage[],
  read: (name: string) => Promise<Image | undefined>,
): Promise<Block[]> {
  const named = thread.flatMap(({ images = [] }) => images).filter((name) => NAME.test(name));
  const newest = [...new Set(named)].slice(-SHOWN);
  const images = await Promise.all(newest.map((name) => read(name).catch(() => undefined)));

  return newest.flatMap((name, index): Block[] => {
    const image = images[index];
    const label = `${name}, from the thread:`;

    return image
      ? [
          { type: "text", text: label },
          { type: "image", ...image },
        ]
      : [];
  });
}
