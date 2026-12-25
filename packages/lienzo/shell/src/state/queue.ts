// Runs what it is given one after another, in the order it was given. Work that
// fails lets the next one run.
export function queue() {
  let last: Promise<unknown> = Promise.resolve();

  return <T>(work: () => Promise<T>): Promise<T> => {
    const done = last.then(work);
    last = done.catch(() => null);

    return done;
  };
}
