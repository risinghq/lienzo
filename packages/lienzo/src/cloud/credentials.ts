import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export type Credentials = { edge: string; token: string; login: string };

export const DEFAULT_EDGE = "https://lienzo.rising.sh";

const fileOf = (home: string) => path.join(home, ".config", "lienzo", "token");

export async function saveCredentials(credentials: Credentials, home = os.homedir()) {
  const file = fileOf(home);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(credentials), { mode: 0o600 });
  // `mode` applies only when the file is new.
  await chmod(file, 0o600);
}

export async function loadCredentials(home = os.homedir()): Promise<Credentials | undefined> {
  try {
    return JSON.parse(await readFile(fileOf(home), "utf8")) as Credentials;
  } catch {
    return undefined;
  }
}
