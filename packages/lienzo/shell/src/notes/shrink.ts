// An agent's model sees no more detail than this, in px on the longer side.
const LONGEST = 2000;

const HEAVIEST = 3 * 1024 * 1024;

const READ_BY_AGENTS = ["image/png", "image/jpeg", "image/gif", "image/webp"];

// The image as an agent can read it: drawn again when it is large or in another
// format. A file the browser cannot draw goes as it is, for lienzo to refuse.
export async function readable(file: File): Promise<Blob> {
  const drawn = await createImageBitmap(file).catch(() => undefined);
  if (!drawn) return file;

  const scale = Math.min(1, LONGEST / Math.max(drawn.width, drawn.height));
  if (scale === 1 && file.size <= HEAVIEST && READ_BY_AGENTS.includes(file.type)) return file;

  const width = Math.max(1, Math.round(drawn.width * scale));
  const height = Math.max(1, Math.round(drawn.height * scale));
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext("2d")!.drawImage(drawn, 0, 0, width, height);

  return canvas.convertToBlob({ type: "image/webp", quality: 0.9 });
}
