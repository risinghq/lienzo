type Amount = { value: number; unit: string };

const NUMBER = String.raw`(?:\d+\.?\d*|\.\d+)`;
const ONE_AMOUNT = new RegExp(`^[-+]?${NUMBER}(%|[a-z]*)$`, "i");
const PARTS = new RegExp(String.raw`\s*(?:(${NUMBER})(%|[a-z]*)|([-+*/()]))`, "iy");

// CSS reads `4px -2px` as two values, and `4px - 2px` as a difference.
const TWO_VALUES = /[\d\w%)]\s+[-+](?=\S)/;

function partsOf(text: string): (Amount | string)[] | undefined {
  const parts: (Amount | string)[] = [];

  PARTS.lastIndex = 0;
  while (PARTS.lastIndex < text.length) {
    const match = PARTS.exec(text);
    if (!match) return undefined;
    parts.push(match[3] ?? { value: Number(match[1]), unit: match[2]!.toLowerCase() });
  }

  return parts;
}

function combine(sign: string, a: Amount, b: Amount): Amount | undefined {
  if (sign === "*") {
    return a.unit && b.unit ? undefined : { value: a.value * b.value, unit: a.unit || b.unit };
  }
  if (sign === "/") return b.unit ? undefined : { value: a.value / b.value, unit: a.unit };

  if (a.unit && b.unit && a.unit !== b.unit) return undefined;
  const value = sign === "+" ? a.value + b.value : a.value - b.value;
  return { value, unit: a.unit || b.unit };
}

function evaluate(parts: (Amount | string)[]): Amount | undefined {
  let at = 0;

  function chain(signs: string, operand: () => Amount | undefined): Amount | undefined {
    let left = operand();
    for (let sign = parts[at]; left && typeof sign === "string" && signs.includes(sign);) {
      at += 1;
      const right = operand();
      left = right && combine(sign, left, right);
      sign = parts[at];
    }
    return left;
  }

  function one(): Amount | undefined {
    const part = parts[at++];
    if (typeof part === "object") return part;
    if (part === "-") {
      const amount = one();
      return amount && { ...amount, value: -amount.value };
    }
    if (part !== "(") return undefined;

    const inner = sum();
    return parts[at++] === ")" ? inner : undefined;
  }

  const product = () => chain("*/", one);
  const sum = () => chain("+-", product);

  const whole = sum();
  return at === parts.length ? whole : undefined;
}

// The draft, or its result when it is a sum typed over one amount, as `120*2`
// over `120px`. Whatever CSS may read as a value itself stays as typed.
export function worked(draft: string, current: string): string {
  const text = draft.trim();
  const held = ONE_AMOUNT.exec(current.trim());
  if (!held || ONE_AMOUNT.test(text) || TWO_VALUES.test(text)) return draft;

  const result = evaluate(partsOf(text) ?? []);
  if (!result || !Number.isFinite(result.value)) return draft;

  const unit = result.unit || held[1]!;
  // `1/3` is a grid line and `16/9` a ratio.
  if (!unit && text.includes("/")) return draft;

  return `${Number(result.value.toFixed(4))}${unit}`;
}
