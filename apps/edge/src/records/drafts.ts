import type { Change } from "@risinghq/lienzo/checkout/change";
import { sha256 } from "./db.ts";

// A draft is what the sessions of a project changed on a branch and nobody
// proposed yet. A session's disk goes with its container, so the draft is what
// the next session of that branch starts from. A branch has at most one, since
// a login has one session open at a time.
//
// The bucket deletes what is under PREFIX after 30 days (docs/cloud.md).
const PREFIX = "drafts/";

// A draft is read whole into the Worker's memory, which is 128 MB.
const MOST_CHARACTERS = 20_000_000;

export type DraftPlace = { project: string; base: string };

// `sha` is the commit the files were changed at.
export type Draft = { sha: string; changed: Change[] };

export type Listed = { base: string; saved: number };

const folderOf = (project: string) => `${PREFIX}${project}/`;

const keyOf = ({ project, base }: DraftPlace) => folderOf(project) + encodeURIComponent(base);

// Tells one state of the changed files from another.
export const digestOf = (changed: Change[]) => sha256(JSON.stringify(changed));

// Keeps the draft in place of the last one. No changes leave no draft.
export async function saveDraft(bucket: R2Bucket, place: DraftPlace, { sha, changed }: Draft) {
  if (changed.length === 0) return dropDraft(bucket, place);

  const text = JSON.stringify(changed);
  if (text.length > MOST_CHARACTERS) throw new Error("the changes are too large to keep");
  await bucket.put(keyOf(place), text, { customMetadata: { sha } });
}

// The commit the draft of the place was made at, if there is a draft.
export async function draftCommit(bucket: R2Bucket, place: DraftPlace) {
  return (await bucket.head(keyOf(place)))?.customMetadata?.sha;
}

// The files of the draft, when it was made at `sha`.
export async function draftChanges(
  bucket: R2Bucket,
  place: DraftPlace,
  sha: string,
): Promise<Change[] | undefined> {
  const held = await bucket.get(keyOf(place));

  return held?.customMetadata?.sha === sha ? held.json<Change[]>() : undefined;
}

export const dropDraft = (bucket: R2Bucket, place: DraftPlace) => bucket.delete(keyOf(place));

// The drafts of a project, the last saved first.
export async function draftsOf(bucket: R2Bucket, project: string): Promise<Listed[]> {
  const prefix = folderOf(project);
  const { objects } = await bucket.list({ prefix });

  return objects
    .map(({ key, uploaded }) => ({
      base: decodeURIComponent(key.slice(prefix.length)),
      saved: uploaded.getTime(),
    }))
    .sort((a, b) => b.saved - a.saved);
}

export async function dropDraftsOf(bucket: R2Bucket, project: string): Promise<void> {
  const { objects } = await bucket.list({ prefix: folderOf(project) });
  await bucket.delete(objects.map(({ key }) => key));
}
