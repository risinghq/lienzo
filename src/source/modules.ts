import path from "node:path";
import { defaultImports } from "./jsx.ts";
import type { Location } from "./location.ts";
import { elementAt, moved, refuse, type ClassAttribute, type Refusal } from "./patch.ts";

// The rule a class attribute names: the stylesheet, relative to the project
// root like a location's file, and the selector.
export type ModuleClass = { ok: true; file: string; selector: string } | Refusal;

const MODULE = ".module.css";

// A CSS identifier with no escape: what `.card` can name without a backslash.
const CLASS = /^(--|-?[a-zA-Z_\u0080-￿])[\w\u0080-￿-]*$/;

// Resolves `{styles.card}` or `{styles["card"]}`, where `styles` is the
// default import of a CSS module, to the rule `.card` of that module.
export function moduleClass(source: string, at: Location, attribute: ClassAttribute): ModuleClass {
  const element = elementAt(source, at);
  if (!element) return moved(at);

  const held = element.attributes.find((candidate) => candidate.name === attribute);
  if (!held?.value) return refuse(`<${element.name}> has no ${attribute}`);

  const member = held.value.member;
  if (!member) {
    return refuse(
      `${attribute} of <${element.name}> is not one CSS module class like {styles.card}`,
    );
  }

  // `styles["a.b"]` would read as the selector `.a.b`, a rule for two classes.
  if (!CLASS.test(member.property)) {
    return refuse(`"${member.property}" is not a class name a selector can state as is`);
  }

  const from = defaultImports(at.file, source).get(member.object);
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
