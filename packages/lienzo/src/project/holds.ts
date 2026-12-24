// How long an agent waits for a file another one holds.
const PATIENCE_MS = 120_000;

// Which note's agent may write each file, while several work at once. A note
// holds a file from its agent's first write to it until the note is resolved.
// While its run goes on nobody else gets the file. Between runs, the next note
// that writes the file takes it over.
export function holds(patience = PATIENCE_MS) {
  const held = new Map<string, number>();
  const running = new Set<number>();
  const waitsFor = new Map<number, number>();
  let freed = Promise.withResolvers<void>();

  function announce() {
    freed.resolve();
    freed = Promise.withResolvers<void>();
  }

  function began(note: number) {
    running.add(note);
  }

  function ended(note: number) {
    if (running.delete(note)) announce();
  }

  function resolved(note: number) {
    for (const [file, holder] of held) if (holder === note) held.delete(file);
    announce();
  }

  // Gives the note every one of the files, or none and returns the note whose
  // run holds one.
  function claim(note: number, files: string[]): number | undefined {
    const holder = files
      .map((file) => held.get(file))
      .find((one) => one !== undefined && one !== note && running.has(one));
    if (holder !== undefined) return holder;

    for (const file of files) held.set(file, note);
    return undefined;
  }

  // Whether the holder waits, itself or through others, for a file of the note.
  function isWaitedOnBy(note: number, holder: number): boolean {
    const next = waitsFor.get(holder);

    return next !== undefined && (next === note || isWaitedOnBy(note, next));
  }

  // Claims the files once they are free. False when they stay held too long,
  // when their holder waits for this note, or when this note's run ends.
  async function wait(note: number, files: string[]): Promise<boolean> {
    if (claim(note, files) === undefined) return true;

    const late = Bun.sleep(patience).then(() => "late" as const);
    for (;;) {
      const holder = claim(note, files);
      if (holder === undefined) return true;
      if (!running.has(note) || isWaitedOnBy(note, holder)) return false;

      waitsFor.set(note, holder);
      const woken = await Promise.race([freed.promise, late]);
      waitsFor.delete(note);
      if (woken === "late") return false;
    }
  }

  const filesOf = (note: number) =>
    [...held].filter(([, holder]) => holder === note).map(([file]) => file);
  const filesOfOthers = (note: number) =>
    [...held].filter(([, holder]) => holder !== note).map(([file]) => file);

  return { began, ended, resolved, claim, wait, filesOf, filesOfOthers };
}

export type Holds = ReturnType<typeof holds>;
