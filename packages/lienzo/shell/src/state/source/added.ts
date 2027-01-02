import type { AddedPropData } from "../../../../src/protocol.ts";
import { read } from "../../api.ts";
import { createAnswer } from "../lib/answer.ts";
import { answered, apply, revision } from "./edits.ts";
import { selected } from "../frames/selection.ts";
import { setWantedValue, shownValue, type Literal } from "./wanted.ts";

// The attributes that installed packages add to the element at `at`. `began` is
// how many edits were answered when they were read.
type Added = { at: string; began: number; attributes: AddedPropData[] };

async function addedTo(at: string): Promise<Added | undefined> {
  const began = answered();
  const result = await read("prop.list", { at });

  return result.ok ? { at, began, attributes: result.data as AddedPropData[] } : undefined;
}

const found = createAnswer(() => {
  revision();
  const at = selected()?.at;

  return at ? addedTo(at) : undefined;
});

export function addedAttributes(): Added | undefined {
  const last = found();

  return last && last.at === selected()?.at ? last : undefined;
}

const keyOf = (at: string, name: string) => `attribute ${at} ${name}`;

export const attributeValue = ({ at, began }: Added, { name, value }: AddedPropData): Literal =>
  shownValue(keyOf(at, name), value, began);

// `json` is the new value as a control gives it, or nothing to take it out.
export async function setAttribute(at: string, name: string, json: string | undefined) {
  const value = json === undefined ? undefined : String(JSON.parse(json));

  await setWantedValue(keyOf(at, name), json, () =>
    apply("prop.set", { at, name, ...(value !== undefined && { value }) }),
  );
}
