import { ATTRIBUTE, type StyleDeclaration } from "../protocol.ts";

export const OVERRIDES_FILE = "lienzo.overrides.css";

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function lineOf(declaration: Pick<StyleDeclaration, "property" | "value">): string {
  return `  ${declaration.property}: ${declaration.value};`;
}

export function patchOverrides(
  source: string,
  at: string,
  declarations: Pick<StyleDeclaration, "property" | "value">[],
): string {
  const selector = `[${ATTRIBUTE}="${at}"]`;
  const block = new RegExp(`^${escaped(selector)} \\{\\n([\\s\\S]*?)^\\}\\n`, "m");
  const held = block.exec(source);

  const lines = new Map<string, string>();
  for (const line of held?.[1]?.split("\n") ?? []) {
    const property = /^\s*([\w-]+)\s*:/.exec(line)?.[1];
    if (property) lines.set(property, line);
  }
  for (const declaration of declarations) lines.set(declaration.property, lineOf(declaration));

  const written = `${selector} {\n${[...lines.values()].join("\n")}\n}\n`;
  if (held) return source.replace(block, () => written);

  const gap = !source || source.endsWith("\n\n") ? "" : source.endsWith("\n") ? "\n" : "\n\n";

  return source + gap + written;
}
