// Stands in for lienzo's module that keeps the records of the elements in the
// developer's state folder. Here they last as long as the page.
import type { Shelf } from "../../../../packages/lienzo/src/project/identity.ts";

export const shelfOf = (root: string) => root;

export function shelfIn(_folder: string): Shelf {
  const records = new Map<string, string>();

  return {
    read: (name) => records.get(name),
    write: (name, text) => void records.set(name, text),
  };
}
