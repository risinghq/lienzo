import type { Result } from "../../../src/protocol.ts";

// What a command that lists things told. A list that could not be read is not
// an empty one, so it says why.
export type Listed<T> = { items: T[]; problem?: string };

export async function listed<T>(asked: Promise<Result>): Promise<Listed<T>> {
  try {
    const result = await asked;

    return result.ok ? { items: result.data as T[] } : { items: [], problem: result.reason };
  } catch {
    return { items: [], problem: "The dev server did not answer." };
  }
}
