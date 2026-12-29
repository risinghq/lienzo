import path from "node:path";
import { CONFIG, parseConfig, type Config } from "./config.ts";
import { stateFolder } from "./state.ts";

// The file a project's settings are in. `committed` is whether it is the
// repository's own lienzo.json, which an edit may change and a pull request
// carries.
export type SettingsFile = { file: string; committed: boolean };

// The lienzo.json at the root when the repository has one, else lienzo's own,
// outside the repository. The second may not exist yet.
export async function settingsFile(root: string): Promise<SettingsFile> {
  const own = path.join(root, CONFIG);
  if (await Bun.file(own).exists()) return { file: own, committed: true };

  return { file: path.join(stateFolder(root), CONFIG), committed: false };
}

// The settings as text, an object of defaults when there are none.
export async function settingsText({ file }: SettingsFile): Promise<string> {
  const held = Bun.file(file);

  return (await held.exists()) ? held.text() : "{}\n";
}

export async function loadConfig(root: string): Promise<Config> {
  const settings = await settingsFile(root);

  // The repository's file is known by its name; lienzo's own needs its path.
  return parseConfig(await settingsText(settings), settings.committed ? CONFIG : settings.file);
}
