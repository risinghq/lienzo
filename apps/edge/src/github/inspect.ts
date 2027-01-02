import { CONFIG, parseConfig, type Config } from "@risinghq/lienzo/config";
import { detect, folders, scriptsOf, type Read } from "@risinghq/lienzo/detect";
import { api, readToken, type Credentials } from "./github.ts";

// A repository at the head of its default branch, read through the App.
export type Tree = { paths: string[]; read: Read };

function readerOf(repo: string, token: string): Read {
  return async (file) => {
    const response = await api(`/repos/${repo}/contents/${file}`, token, {
      accept: "application/vnd.github.raw+json",
    });

    return response.ok ? response.text() : undefined;
  };
}

async function listFiles(repo: string, token: string): Promise<string[]> {
  const response = await api(`/repos/${repo}/git/trees/HEAD?recursive=1`, token);
  if (!response.ok) return [];

  const { tree } = (await response.json()) as { tree: { path: string; type: string }[] };

  return tree.filter((entry) => entry.type === "blob").map((entry) => entry.path);
}

// Undefined when the App cannot read the repository.
export async function treeOf(credentials: Credentials, repo: string): Promise<Tree | undefined> {
  const token = await readToken(credentials, repo);

  return token ? { paths: await listFiles(repo, token), read: readerOf(repo, token) } : undefined;
}

// The folders of the repository that hold an app lienzo can open.
export const appsIn = ({ paths, read }: Tree): Promise<string[]> => folders(paths, read);

// The settings an app starts with, from its stack. Undefined when the folder
// holds none lienzo knows.
export async function settingsFor(
  { paths, read }: Tree,
  root: string,
): Promise<Config | undefined> {
  const detected = await detect(root, paths, read);

  return detected && parseConfig(JSON.stringify(detected.config));
}

export type Folder = {
  // The scripts of its package.json, one of which starts the dev server.
  scripts: string[];

  // It commits its own lienzo.json, which a session reads in place of the project's.
  hasConfig: boolean;
};

export async function folderOf(
  credentials: Credentials,
  repo: string,
  root: string,
): Promise<Folder | undefined> {
  const token = await readToken(credentials, repo);
  if (!token) return undefined;

  const read = readerOf(repo, token);
  const inside = (file: string) => (root === "" ? file : `${root}/${file}`);
  const [manifest, config] = await Promise.all([
    read(inside("package.json")),
    read(inside(CONFIG)),
  ]);

  return { scripts: scriptsOf(manifest), hasConfig: config !== undefined };
}
