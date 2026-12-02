import { detect, folders, type Detected, type Read } from "@risinghq/lienzo/detect";
import { readToken } from "./github.ts";

type Credentials = { id: string; key: string };

export type Found = { root: string; detected: Detected | undefined };

const github = (path: string, token: string, accept = "application/vnd.github+json") =>
  fetch(`https://api.github.com${path}`, {
    headers: {
      authorization: `Bearer ${token}`,
      accept,
      "user-agent": "lienzo-edge",
      "x-github-api-version": "2022-11-28",
    },
  });

async function listFiles(repo: string, token: string): Promise<string[]> {
  const response = await github(`/repos/${repo}/git/trees/HEAD?recursive=1`, token);
  if (!response.ok) return [];

  const { tree } = (await response.json()) as { tree: { path: string; type: string }[] };

  return tree.filter((entry) => entry.type === "blob").map((entry) => entry.path);
}

// What lienzo detects in `repo` at its default branch: the folder `root` names,
// or when `root` is empty the repository's top if it is an app, else the
// shallowest folder that is. `detected` is undefined when the App cannot read
// the repository or no folder holds a stack lienzo knows.
export async function inspect(
  credentials: Credentials,
  repo: string,
  root: string,
): Promise<Found> {
  const token = await readToken(credentials, repo);
  if (!token) return { root, detected: undefined };

  const paths = await listFiles(repo, token);
  const read: Read = async (file) => {
    const response = await github(
      `/repos/${repo}/contents/${file}`,
      token,
      "application/vnd.github.raw+json",
    );

    return response.ok ? response.text() : undefined;
  };

  const here = await detect(root, paths, read);
  if (here || root !== "") return { root, detected: here };

  const [first] = await folders(paths, read);

  return first === undefined
    ? { root, detected: undefined }
    : { root: first, detected: await detect(first, paths, read) };
}
