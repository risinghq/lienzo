import { parseConfig } from "../project/config.ts";
import { detect, folders, type Detected, type Read } from "../project/detect.ts";
import type { Credentials } from "./credentials.ts";

export type Checkout = {
  // OWNER/NAME of the `origin` remote, or undefined when it is not on GitHub.
  repo: string | undefined;
  // The working folder relative to the repository's top, "" at the top.
  root: string;
  paths: string[];
  read: Read;
  // The text of the project's lienzo.json, when the folder has one.
  config: string | undefined;
};

export type Choice = { root: string; detected: Detected | undefined };

// The folder to offer: the one the person stands in, else the shallowest with
// a stack lienzo knows.
export async function choose(checkout: Checkout): Promise<Choice> {
  const here = await detect(checkout.root, checkout.paths, checkout.read);
  if (here) return { root: checkout.root, detected: here };

  const [first] = await folders(checkout.paths, checkout.read);
  if (first === undefined) return { root: checkout.root, detected: undefined };

  return { root: first, detected: await detect(first, checkout.paths, checkout.read) };
}

export function describe(repo: string, choice: Choice): string {
  const { root, detected } = choice;
  const where = `${repo}${root === "" ? "" : `/${root}`}`;
  if (!detected) return `${where}: no stack lienzo knows`;

  const frames = detected.config.frames.map((frame) => frame.path).join(" ");

  return `${where}: ${detected.stack}${detected.manager ? ` with ${detected.manager}` : ""}, build "${detected.config.build}" to ${detected.config.output}, frames ${frames}`;
}

// POST /projects. A lienzo.json the folder already holds is the project's
// config as it stands; otherwise the detected one is sent.
export async function link(
  credentials: Credentials,
  checkout: Checkout,
  choice: Choice,
  fetcher: typeof fetch,
): Promise<string> {
  if (!checkout.repo) throw new Error("the `origin` remote is not a GitHub repository");
  const config = checkout.config === undefined ? choice.detected?.config : undefined;
  if (checkout.config !== undefined) parseConfig(checkout.config);

  const response = await fetcher(`${credentials.edge}/projects`, {
    method: "POST",
    headers: { authorization: `Bearer ${credentials.token}` },
    body: JSON.stringify({ repo: checkout.repo, root: choice.root, config }),
  });
  if (!response.ok) throw new Error(`${response.status} ${await response.text()}`);

  return ((await response.json()) as { url: string }).url;
}
