import type { ElementData } from "../../../../src/protocol.ts";
import { read } from "../../api.ts";
import { following, reachOf } from "./alike.ts";
import { createAnswer } from "../lib/answer.ts";
import { apply, applyTogether, revision } from "./edits.ts";
import { detail } from "./read.ts";
import { addresses, selection } from "../frames/selection.ts";
import { reachedVariants } from "./writing.ts";

const classesIn = (list: string) => list.split(/\s+/).filter(Boolean);

type Stated = { at: string; classes: string[] | null };

async function statedAt(at: string): Promise<Stated> {
  const result = await read("element.get", { at });
  const list = result.ok ? (result.data as ElementData).classes : null;

  return { at, classes: list === null ? null : classesIn(list) };
}

const ofSeveral = createAnswer(() => {
  revision();

  return selection().length > 1 ? Promise.all(addresses().map(statedAt)) : undefined;
});

function stated(): Stated[] {
  if (selection().length > 1) return ofSeveral() ?? [];

  const known = detail();
  if (!known) return [];

  const { classes } = known.data;
  return [{ at: known.at, classes: classes === null ? null : classesIn(classes) }];
}

// The classes every selected element states, or null when code computes those
// of one of them.
export function sharedClasses(): string[] | null {
  const lists = stated().map(({ classes }) => classes);
  const [first, ...others] = lists;
  if (!first || lists.includes(null)) return null;

  return first.filter((name) => others.every((list) => list!.includes(name)));
}

function write(name: "class.set" | "class.remove", places: string[], className: string) {
  const calls = places.map((at) => ({ name, params: { at, class: className } }));
  const [only, ...more] = calls;
  if (!only) return undefined;

  return more.length === 0 ? apply(only.name, only.params) : applyTogether(calls);
}

export const addClass = (name: string) => write("class.set", addresses(), name);

// `followers` lose it too, where they state it.
export async function removeClass(name: string, followers: string[] = []) {
  const known = [...stated(), ...(await Promise.all(followers.map(statedAt)))];
  const holding = known.filter(({ classes }) => classes?.includes(name));

  return write(
    "class.remove",
    holding.map(({ at }) => at),
    name,
  );
}

const under = (variant: string, name: string) => (variant ? `${variant}:${name}` : name);

// The one of `names` in effect where the style fields write, with the class
// that states it: a wider screen takes the class of a narrower one until it has
// its own.
export function classInEffect(names: string[]): { name: string; stated: string } | undefined {
  const classes = sharedClasses() ?? [];
  const found = reachedVariants().flatMap((variant) =>
    names
      .map((name) => ({ name, stated: under(variant, name) }))
      .filter((one) => classes.includes(one.stated)),
  );

  return found.at(-1);
}

// A step of a scale, which states this property. The elements that keep the
// shape of the selected one take it too.
export const addStep = (name: string, property: string) =>
  write("class.set", reachOf([property]), under(reachedVariants().at(-1) ?? "", name));

export const removeStep = (name: string, property: string) =>
  removeClass(
    name,
    following([property]).map(({ at }) => at),
  );
