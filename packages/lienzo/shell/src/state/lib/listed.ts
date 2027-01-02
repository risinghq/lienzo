import type { Result } from "../../../../src/protocol.ts";

// What a command that lists things told. A list that could not be read is not
// an empty one, so it says why.
export type Listed<T> = { items: T[]; problem?: string };

// `itemsIn` finds the list in what the command returned.
export async function listed<T>(
  asked: Promise<Result>,
  itemsIn = (data: unknown) => data as T[],
): Promise<Listed<T>> {
  try {
    const result = await asked;

    return result.ok ? { items: itemsIn(result.data) } : { items: [], problem: result.reason };
  } catch {
    return { items: [], problem: "The dev server did not answer." };
  }
}
