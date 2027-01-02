import {
  createDeferred,
  createEffect,
  createRoot,
  type Accessor,
  type Refreshable,
} from "solid-js";

export type Answer<T> = Refreshable<Accessor<T | undefined>>;

const ignore = () => {};

// What a question to the server or to a page was last answered, asked again when
// a signal that `ask` reads before it waits changes. The last answer stays until
// the next one is there. A question that fails has none.
export function createAnswer<T>(ask: () => Promise<T> | undefined): Answer<T> {
  return createRoot(() => {
    const answer = createDeferred(() => ask()?.catch(() => undefined), {
      loadingValue: undefined,
    }) as Answer<T>;

    // One that nothing observes asks again at every read, and is never answered.
    createEffect(answer, ignore);

    return answer;
  });
}
