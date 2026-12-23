import path from "node:path";
import type { Project } from "../project/project.ts";

// Where Nuxt and unplugin-vue-components write the components a template can
// name with no import.
const TABLES = [".nuxt/components.d.ts", "components.d.ts", "src/components.d.ts"];

const ROW = /(?:const |^\s*['"]?)([\w-]+)['"]?\s*:\s*typeof import\(\s*['"]([^'"]+)['"]\s*\)/gm;

// The name each such file goes by. Empty for a project that imports its
// components.
export async function registeredIn(project: Project): Promise<Map<string, string>> {
  const names = new Map<string, string>();

  for (const table of TABLES) {
    const file = Bun.file(path.join(project.root, table));
    if (!(await file.exists())) continue;

    for (const [, name, from] of (await file.text()).matchAll(ROW)) {
      const named = path.posix.join(path.posix.dirname(table), from!);
      if (!names.has(named)) names.set(named, name!);
    }
  }

  return names;
}
