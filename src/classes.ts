import { twMerge } from "tailwind-merge";

function split(list: string): string[] {
  return list.split(/\s+/).filter(Boolean);
}

// Tailwind decides which utilities override each other: `p-2` and `p-8`, but
// not `p-2` and `md:p-8`.
function conflicts(existing: string, added: string): boolean {
  return twMerge(`${existing} ${added}`) === added;
}

// The class takes the place of the first one it overrides, so the list keeps
// its order. With none to override it goes last.
export function withClass(list: string, added: string): string {
  const out: string[] = [];
  let placed = false;
  for (const existing of split(list)) {
    if (existing !== added && !conflicts(existing, added)) out.push(existing);
    else if (!placed) placed = out.push(added) > 0;
  }
  if (!placed) out.push(added);
  return out.join(" ");
}

export function withoutClass(list: string, removed: string): string {
  return split(list)
    .filter((existing) => existing !== removed)
    .join(" ");
}
