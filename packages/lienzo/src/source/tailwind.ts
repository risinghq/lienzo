import { twMerge } from "tailwind-merge";

export function classesOf(list: string): string[] {
  return list.split(/\s+/).filter(Boolean);
}

// Tailwind decides which utilities override each other: `p-2` and `p-8`, but
// not `p-2` and `md:p-8`.
function overrides(added: string, existing: string): boolean {
  const last = labelled(added);

  return twMerge(`${labelled(existing)} ${last}`) === last;
}

// The merger takes `font-[Georgia,serif]` for a weight, and drops `font-bold`
// for it. The label is Tailwind's own way to say it is a family.
const labelled = (name: string) =>
  name.replace(/(^|:)font-\[(?!\d|var\(|calc\(|[\w-]+:)/, "$1font-[family-name:");

// The class takes the place of the first one it overrides, so the list keeps
// its order. With none to override it goes last. `replacedToo` names classes it
// overrides that only the project's theme can tell.
export function withClass(list: string, added: string, replacedToo?: Set<string>): string {
  const out: string[] = [];
  let placed = false;

  for (const existing of classesOf(list)) {
    const replaced = existing === added || overrides(added, existing) || replacedToo?.has(existing);

    if (!replaced) {
      out.push(existing);
    } else if (!placed) {
      out.push(added);
      placed = true;
    }
  }

  if (!placed) out.push(added);

  return out.join(" ");
}

// For a project without Tailwind, where no class name says what it overrides.
export function withPlainClass(list: string, added: string): string {
  const held = classesOf(list);

  return held.includes(added) ? held.join(" ") : [...held, added].join(" ");
}

export function withoutClass(list: string, removed: string): string {
  return classesOf(list)
    .filter((existing) => existing !== removed)
    .join(" ");
}
