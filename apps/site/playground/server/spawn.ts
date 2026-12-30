import type { Run } from "../../../../packages/lienzo/src/project/spawn.ts";

export type { Run };

export const spawnIn = async (_: string, [program]: string[]): Promise<Run> => ({
  ok: false,
  out: "",
  err: `the playground runs no ${program}`,
  bytes: new Uint8Array(),
});
