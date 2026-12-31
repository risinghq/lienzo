import type { Step } from "../project/step.ts";

// `capture` sends the source of both functions to pages that have no bridge, so
// neither uses anything from outside but the other.

// What an element is to a person: its tag, and its label or its text.
export function saysOf(node: Element): string {
  const LONGEST = 60;
  const label =
    node.getAttribute("aria-label") ?? node.getAttribute("placeholder") ?? node.textContent ?? "";

  return `${node.localName} ${label.replace(/\s+/g, " ").trim().slice(0, LONGEST)}`.trim();
}

// The element a step acts on. Its place in the source comes first. Lines move
// as people edit, so when the place holds something else, the element that says
// what the step's did is taken.
export function targetOf(attribute: string, { at, nth, says }: Step): Element | null {
  const stamped = (stamp: string) =>
    document.querySelectorAll(`[${attribute}="${CSS.escape(stamp)}"]`);

  const placed = stamped(at);
  const there = nth === undefined && placed.length > 1 ? null : (placed[nth ?? 0] ?? null);
  if (says === undefined || (there && saysOf(there) === says)) return there;

  const alike = [...document.querySelectorAll(`[${attribute}]`)].filter(
    (node) => saysOf(node) === says,
  );
  if (alike.length === 1) return alike[0]!;

  // The rows of one list say the same, and the step's is told by its index.
  const stamps = new Set(alike.map((node) => node.getAttribute(attribute)!));
  if (stamps.size === 1 && nth !== undefined) return stamped([...stamps][0]!)[nth] ?? null;

  // Its own text may be what was edited.
  return there?.localName === says.split(" ")[0] ? there : null;
}
