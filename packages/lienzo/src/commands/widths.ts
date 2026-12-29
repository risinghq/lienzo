import { sourceFiles } from "../project/files.ts";
import type { Project } from "../project/project.ts";
import type { Breakpoint } from "../protocol.ts";
import { COMMON_WIDTHS, minWidths, type MinWidth } from "../source/breakpoints.ts";
import { read } from "./file.ts";

export const BREAKPOINT =
  "a width in px, such as 768; the property then holds from that width up, in a new @media block when the CSS rule has none";

// The min-width queries the project's stylesheets state, those of `first`
// before the rest.
async function statedWidths(project: Project, first: string): Promise<MinWidth[]> {
  const files = [...new Set([first, ...(await sourceFiles(project.root, ".css"))])];
  const sheets = await Promise.all(files.map((file) => read(project, file)));

  return sheets.flatMap(({ source }, at) => minWidths(files[at]!, source));
}

// The widths a rule of the file can be written from.
export async function ruleBreakpoints(project: Project, file: string): Promise<Breakpoint[]> {
  const stated = await statedWidths(project, file);
  const widths = stated.length > 0 ? stated.map(({ width }) => width) : COMMON_WIDTHS;

  return [...new Set(widths)].sort((a, b) => a - b).map((width) => ({ name: "", width }));
}

// The query a new block for the width opens with, worded as the project does.
export async function queryFrom(project: Project, file: string, width: number): Promise<MinWidth> {
  const known = (await statedWidths(project, file)).find((stated) => stated.width === width);

  return known ?? { width, query: `(min-width: ${width}px)` };
}

// The width a `breakpoint` parameter names, or undefined when it names none.
export function widthIn(breakpoint: string): number | undefined {
  const width = Number(breakpoint);

  return width > 0 && Number.isFinite(width) ? width : undefined;
}
