const NAMESPACED = /^--([^-]+)-(.+)$/;

export function labelOf(name: string): string {
  return NAMESPACED.exec(name)?.[2] ?? name.slice(2);
}

export function namespaceOf(name: string): string {
  return NAMESPACED.exec(name)?.[1] ?? "other";
}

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

  return system ? `${system} (system)` : (variant ?? selectorLabel(theme) ?? theme);
}
