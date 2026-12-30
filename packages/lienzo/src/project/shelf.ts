import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Shelf } from "./identity.ts";
import { stateFolder } from "./state.ts";

// Where the records of a project's elements are kept.
export const shelfOf = (root: string) => path.join(stateFolder(root), "elements");

// Names the records in a folder for as long as they last. A cache that holds
// ids, such as Turbopack's, is stale once the name differs.
export function epochOf(folder: string): string {
  const file = path.join(folder, "epoch");

  mkdirSync(folder, { recursive: true });
  try {
    writeFileSync(file, randomUUID(), { flag: "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }

  return readFileSync(file, "utf8");
}

// Keeps the records of an identity in a folder.
export function shelfIn(folder: string): Shelf {
  return {
    read(name) {
      try {
        return readFileSync(path.join(folder, name), "utf8");
      } catch {
        return undefined;
      }
    },

    // Two processes can write one record, and a reader must never see half.
    write(name, text) {
      const draft = path.join(folder, `${name}.${process.pid}`);

      mkdirSync(folder, { recursive: true });
      writeFileSync(draft, text);
      renameSync(draft, path.join(folder, name));
    },
  };
}
