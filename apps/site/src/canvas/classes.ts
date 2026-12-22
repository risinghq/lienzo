// The subset of Tailwind the demo pages use, resolved by frame width instead of
// by media query, because every frame on the page shares one viewport.
export const BREAKPOINTS = { md: 768, xl: 1280 } as const;

type Breakpoint = keyof typeof BREAKPOINTS;

export const STEP = 4;

const SPACING: Record<string, string> = {
  p: "padding",
  px: "padding-inline",
  py: "padding-block",
  pt: "padding-top",
  pr: "padding-right",
  pb: "padding-bottom",
  pl: "padding-left",
  gap: "gap",
  "gap-x": "column-gap",
  "gap-y": "row-gap",
};

const OVERRIDES: Record<string, string[]> = {
  p: ["px", "py", "pt", "pr", "pb", "pl"],
  px: ["pr", "pl"],
  py: ["pt", "pb"],
  gap: ["gap-x", "gap-y"],
};

const TEXT_SIZES: Record<string, string> = {
  sm: "14px",
  base: "16px",
  lg: "18px",
  xl: "20px",
  "2xl": "24px",
  "4xl": "36px",
  "5xl": "48px",
  "6xl": "60px",
  "7xl": "72px",
  "8xl": "96px",
};

const FIXED: Record<string, string> = {
  flex: "display:flex",
  grid: "display:grid",
  "flex-col": "flex-direction:column",
  "items-start": "align-items:flex-start",
  "justify-end": "justify-content:flex-end",
  "justify-center": "justify-content:center",
  "w-full": "width:100%",
  "h-full": "height:100%",
  "order-last": "order:9999",
  "object-cover": "object-fit:cover",
  "font-medium": "font-weight:500",
  "font-semibold": "font-weight:600",
  "tracking-tight": "letter-spacing:-0.035em",
  "leading-none": "line-height:1",
  "leading-snug": "line-height:1.375",
  "text-balance": "text-wrap:balance",
  "rounded-none": "border-radius:0",
  "rounded-md": "border-radius:6px",
  "rounded-xl": "border-radius:12px",
  "rounded-full": "border-radius:9999px",
};

type Parsed = { variant: Breakpoint | ""; name: string };

function parse(className: string): Parsed {
  const [variant, name] = className.split(":");
  return name === undefined
    ? { variant: "", name: className }
    : { variant: variant as Breakpoint, name };
}

function groupOf(name: string): string {
  const spacing = /^(.+)-(\d+(?:\.\d+)?)$/.exec(name);
  if (spacing && SPACING[spacing[1]!]) return spacing[1]!;
  if (name.startsWith("text-") && TEXT_SIZES[name.slice(5)]) return "text";
  if (name.startsWith("rounded-")) return "rounded";
  return name;
}

function declarationOf(name: string): string {
  if (FIXED[name]) return FIXED[name];

  const group = groupOf(name);
  if (SPACING[group]) return `${SPACING[group]}:${Number(name.slice(group.length + 1)) * STEP}px`;
  if (group === "text") return `font-size:${TEXT_SIZES[name.slice(5)]}`;

  const columns = /^grid-cols-(\d+)$/.exec(name);
  if (columns) return `grid-template-columns:repeat(${columns[1]},minmax(0,1fr))`;

  const aspect = /^aspect-(\d+)\/(\d+)$/.exec(name);
  if (aspect) return `aspect-ratio:${aspect[1]}/${aspect[2]}`;
  if (name.startsWith("bg-")) return `background:var(--color-${name.slice(3)})`;
  if (name.startsWith("text-")) return `color:var(--color-${name.slice(5)})`;

  throw new Error(`the demo has no CSS for ${name}`);
}

export const isActive = (className: string, width: number): boolean => {
  const { variant } = parse(className);
  return variant === "" || width >= BREAKPOINTS[variant];
};

export function cssOf(classes: string[], width: number): string {
  const order = Object.keys(SPACING);
  return classes
    .filter((className) => isActive(className, width))
    .map(parse)
    .map(({ variant, name }) => ({
      at: variant ? BREAKPOINTS[variant] : 0,
      rank: order.indexOf(groupOf(name)),
      css: declarationOf(name),
    }))
    .sort((a, b) => a.at - b.at || a.rank - b.rank)
    .map(({ css }) => css)
    .join(";");
}

export function variantAt(width: number): string {
  if (width >= BREAKPOINTS.xl) return "xl:";
  return width >= BREAKPOINTS.md ? "md:" : "";
}

export function withClass(classes: string[], added: string): string[] {
  const { variant, name } = parse(added);
  const group = groupOf(name);
  const replaced = new Set([group, ...(OVERRIDES[group] ?? [])]);
  const isReplaced = (className: string) => {
    const other = parse(className);
    return other.variant === variant && replaced.has(groupOf(other.name));
  };
  const at = classes.findIndex(isReplaced);
  const kept = classes.filter((className) => !isReplaced(className));
  kept.splice(at === -1 ? kept.length : at, 0, added);

  return kept;
}
