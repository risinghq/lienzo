import { sourceFiles } from "../project/files.ts";
import type { Project } from "../project/project.ts";
import { elementAt } from "../source/language.ts";
import type { Location } from "../source/location.ts";
import { refuse, type Refusal } from "../source/refusal.ts";
import { plainSelectors } from "../source/rules.ts";
import { compare, nodeAt, selects, type Specificity } from "../source/selects.ts";
import { read } from "./file.ts";

type Met = { file: string; selector: string; specificity: Specificity };

// The stylesheets that can style any element. A CSS module's classes are
// renamed, so its selectors meet no class a source states.
async function sheetsOf(project: Project): Promise<string[]> {
  const files = await sourceFiles(project.root, ".css");

  return files.filter((file) => !file.endsWith(".module.css"));
}

// The rule that styles the element most specifically, of those in its own
// file's style blocks and in the project's stylesheets that the source shows it
// meets. Undefined when it meets none. Of two in different files, which one the
// page loads last is not in the source, so they are refused.
export async function plainRule(
  project: Project,
  at: Location,
  source: string,
): Promise<{ ok: true; file: string; selector: string } | Refusal | undefined> {
  const found = elementAt(source, at);
  if (!found.ok) return found;

  const { elements, element, language } = found;
  const node = nodeAt(source, elements, element.start, language, project.classAttribute)!;

  // A framework scopes a component's block by one more class or attribute.
  const own = plainSelectors(at.file, source).flatMap((selector): Met[] => {
    const [ids, classes, tags] = selects(node, selector) ?? [];
    if (ids === undefined) return [];

    return [{ file: at.file, selector, specificity: [ids, classes! + 1, tags!] }];
  });
  const shared = await Promise.all(
    (await sheetsOf(project)).map(async (file): Promise<Met[]> => {
      const css = (await read(project, file)).source;

      return plainSelectors(file, css).flatMap((selector) => {
        const specificity = selects(node, selector);
        return specificity ? [{ file, selector, specificity }] : [];
      });
    }),
  );

  const met = [...own, ...shared.flat()].sort((one, other) =>
    compare(one.specificity, other.specificity),
  );
  const strongest = met.at(-1);
  if (!strongest) return undefined;

  const rival = met.findLast(
    ({ file, specificity }) =>
      file !== strongest.file && compare(specificity, strongest.specificity) === 0,
  );
  if (rival) {
    const names = [rival, strongest].map(({ file, selector }) => `${selector} of ${file}`);
    return refuse(`${names.join(" and ")} both select it; name one with rule.set`);
  }

  return { ok: true, file: strongest.file, selector: strongest.selector };
}
