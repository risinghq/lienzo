import path from "node:path";
import { tagAt, type ClassAttribute } from "./language.ts";
import type { Location } from "./location.ts";
import { refuse, type Refusal } from "./refusal.ts";

// The rule a class attribute names: the stylesheet, relative to the project
// root like a location's file, and the selector.
export type ModuleClass = { ok: true; file: string; selector: string } | Refusal;

const MODULE = ".module.css";

// A CSS identifier with no escape: what `.card` can name without a backslash.
const CLASS = /^(--|-?[a-zA-Z_\u0080-￿])[\w\u0080-￿-]*$/;

// The first CSS module a file imports, and the name it has there.
export function moduleOf(
  file: string,
  imports: Map<string, string>,
): { name: string; file: string } | undefined {
  const found = [...imports].find(([, from]) => from.endsWith(MODULE) && from.startsWith("."));

  return found && { name: found[0], file: path.posix.join(path.posix.dirname(file), found[1]) };
}

// Resolves `{styles.card}` or `{styles["card"]}`, where `styles` is the
// default import of a CSS module, to the rule `.card` of that module.
export function moduleClass(source: string, at: Location, attribute: ClassAttribute): ModuleClass {
  const tag = tagAt(source, at);
  if (!tag.ok) return tag;

  const member = tag.member(attribute);
  if (!member.ok) return member;

  // `styles["a.b"]` would read as the selector `.a.b`, a rule for two classes.
  if (!CLASS.test(member.property)) {
    return refuse(`"${member.property}" is not a class name a selector can state as is`);
  }

  const from = member.from;
  if (from === undefined) return refuse(`${member.object} is not a default import`);
  if (!from.endsWith(MODULE)) {
    return refuse(`${member.object} comes from "${from}", not a ${MODULE}`);
  }
  if (!from.startsWith("./") && !from.startsWith("../")) {
    return refuse(`"${from}" is not a path relative to ${at.file}`);
  }

  const file = path.posix.join(path.posix.dirname(at.file), from);

  return { ok: true, file, selector: `.${member.property}` };
}
