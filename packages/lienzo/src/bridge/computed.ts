const ALIGNMENT = /^(align|justify)-(content|items|self)$/;

// The computed value of a property, in the words source uses for it. Chrome 159
// answers `flow-start` where the page says `flex-start`, a name that neither
// Tailwind nor older browsers know.
export function computedOf(node: Element, property: string): string {
  const value = getComputedStyle(node).getPropertyValue(property);

  return ALIGNMENT.test(property) ? value.replace(/\bflow-(start|end)\b/, "flex-$1") : value;
}
