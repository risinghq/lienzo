import { read } from "../commands/file.ts";
import { placeIn } from "../project/anchor.ts";
import type { Project } from "../project/project.ts";
import type { FoundPlace, SeenPlace } from "../protocol.ts";
import { parseLocation } from "../source/location.ts";

// How many texts are kept, the last ones used.
const KEPT = 100;

// Finds again the elements a canvas saw, through edits made outside it. It
// keeps each text a canvas was told of, so an element's place in that text can
// be looked for in the file as it is now.
export function places(project: Project) {
  const texts = new Map<string, string>();

  function keep(text: string): string {
    const key = Bun.hash(text).toString(36);
    texts.delete(key);
    texts.set(key, text);
    if (texts.size > KEPT) texts.delete(texts.keys().next().value!);

    return key;
  }

  async function find({ at, seen }: SeenPlace): Promise<FoundPlace> {
    const now = await read(project, parseLocation(at).file).catch(() => undefined);
    if (!now) return { from: at, to: null };

    const before = seen === undefined ? undefined : texts.get(seen);
    const to = before === undefined ? at : placeIn(before, now.source, at);

    return { from: at, to, seen: keep(now.source) };
  }

  return { find: (asked: SeenPlace[]) => Promise.all(asked.map(find)) };
}
