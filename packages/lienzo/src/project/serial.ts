export type Serial = <T>(task: () => Promise<T>) => Promise<T>;

// Runs tasks one at a time, in the order they came. One that fails does not
// hold up the next.
export function serial(): Serial {
  let last: Promise<unknown> = Promise.resolve();

  return (task) => {
    const next = last.then(task, task);
    last = next.catch(() => {});
    return next;
  };
}
