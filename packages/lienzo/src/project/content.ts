// What a file holds, as the text the edit log keeps. UTF-8 text is itself. For
// any other file, such as a PDF, `bytes` has it hold one character per byte, so
// that it comes back as it was.

export async function contentAt(file: string, bytes?: boolean): Promise<string | undefined> {
  const source = Bun.file(file);
  if (!(await source.exists())) return undefined;

  return bytes ? Buffer.from(await source.arrayBuffer()).toString("latin1") : source.text();
}

export async function writeContent(file: string, content: string, bytes?: boolean) {
  await Bun.write(file, bytes ? Buffer.from(content, "latin1") : content);
}

// The content as git's output and a plain read of the file give it.
export const textIn = (content: string, bytes?: boolean): string =>
  bytes ? new TextDecoder().decode(Buffer.from(content, "latin1")) : content;
