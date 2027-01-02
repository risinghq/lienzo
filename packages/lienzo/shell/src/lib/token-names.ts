// What a Tailwind theme calls its namespaces. The rest of a name in one says
// what the token is; any other name is only clear whole.
const NAMESPACES = new Set([
  "animate",
  "aspect",
  "blur",
  "breakpoint",
  "color",
  "container",
  "drop",
  "ease",
  "font",
  "inset",
  "leading",
  "perspective",
  "radius",
  "shadow",
  "spacing",
  "text",
  "tracking",
]);

const PARTS = /^--([^-]+)(?:-(.+))?$/;

export const prefixOf = (name: string) => PARTS.exec(name)?.[1];

export function namespaceOf(name: string): string | undefined {
  const prefix = prefixOf(name);

  return prefix && NAMESPACES.has(prefix) ? prefix : undefined;
}

export const labelOf = (name: string): string =>
  (namespaceOf(name) && PARTS.exec(name)?.[2]) || name;

const ATTRIBUTE = /\[(?:data-)?([\w-]+)(?:=["']?([^"'\]]+)["']?)?\]/;

// `.dark` and `[data-theme="dark"]` read as `dark`, and
// `[data-density="compact"]` as `density compact`.
function selectorLabel(selector: string): string | undefined {
  const chosen = selector.replace(/:not\([^)]*\)/g, "");
  const [, attribute, value] = ATTRIBUTE.exec(chosen) ?? [];
  if (value) return attribute === "theme" ? value : `${attribute} ${value}`;

  return attribute ?? /\.([\w-]+)/.exec(chosen)?.[1];
}

export function themeLabel(theme: string): string {
  const system = /\(prefers-[\w-]+: ?([\w-]+)\)/.exec(theme)?.[1];
  const variant = /^@variant ([\w-]+)/.exec(theme)?.[1];

  return system ? `system ${system}` : (variant ?? selectorLabel(theme) ?? theme);
}
