import path from "node:path";
import { designOf } from "../project/design.ts";
import type { Project } from "../project/project.ts";
import type { Result } from "../protocol.ts";
import { tagAt } from "../source/language.ts";
import { OVERRIDES_FILE, patchOverrides } from "../source/overrides.ts";
import { refuse } from "../source/refusal.ts";
import { declarationsOf } from "../source/style.ts";
import { editFile, open } from "./file.ts";

export async function classIsComputed(project: Project, at: string): Promise<boolean> {
  const { location, source } = await open(project, at);
  const tag = tagAt(source, location);

  return tag.ok && !tag.classes(project.classAttribute).ok;
}

export async function overrideClass(project: Project, at: string, added: string): Promise<Result> {
  const { location } = await open(project, at);
  const design = project.tailwind ? await designOf(project, location.file) : undefined;
  if (!design) return refuse("an override needs Tailwind to turn the class into CSS");

  const declarations = declarationsOf(design.system, added);
  if (declarations.length === 0) return refuse(`Tailwind has no CSS for ${added}`);
  if (declarations.some((declaration) => declaration.variant)) {
    return refuse(`${added} holds a variant, which an override does not carry`);
  }

  const file = path.join(project.root, OVERRIDES_FILE);
  if (!(await Bun.file(file).exists())) await Bun.write(file, "");

  const result = await editFile(project, OVERRIDES_FILE, (source) => ({
    ok: true,
    code: patchOverrides(source, at, declarations),
  }));

  return result.ok ? { ...result, rung: "override" } : result;
}
