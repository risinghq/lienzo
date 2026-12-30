import {
  fileOf,
  formatId,
  formatLocation,
  offsetOf,
  parseAddress,
  positionOf,
  type Location,
} from "../source/location.ts";
import type { Project } from "./project.ts";

// Gives the id of the element that starts at an offset of the file's text.
export function idsIn(
  project: Pick<Project, "identity">,
  file: string,
  source: string,
): (offset: number) => string {
  const { identity } = project;
  const keys = identity.keys(file, source);
  const keyAt = new Map(
    identity.elements(file, source).map((element, index) => [element.start, keys[index]!]),
  );

  return (offset) => {
    const key = keyAt.get(offset);
    if (key === undefined) throw new Error(`no element of ${file} starts there`);

    return formatId({ file, key });
  };
}

// Gives an element's address as the command's caller reads it: an id for the
// canvas, a line for an agent or a terminal.
export function addressesIn(
  project: Project,
  file: string,
  source: string,
): (offset: number) => string {
  return project.ids
    ? idsIn(project, file, source)
    : (offset) => formatLocation({ file, ...positionOf(source, offset) });
}

// Where an address points in the file's text, or undefined for an id whose
// element is gone. A location is where it says, and `elementAt` refuses one
// that no element starts at.
export function find(project: Project, at: string, source: string): Location | undefined {
  const address = parseAddress(at);
  if (!("key" in address)) return address;

  const { file, key } = address;
  const index = project.identity.keys(file, source).indexOf(key);
  if (index < 0) return undefined;

  return { file, ...positionOf(source, project.identity.elements(file, source)[index]!.start) };
}

export function locate(project: Project, at: string, source: string): Location {
  const found = find(project, at, source);
  if (!found) throw new Error(`the element is no longer in ${fileOf(at)}`);

  return found;
}

// The id of the element an address names. Throws when it names none.
export function idOf(project: Project, at: string, source: string): string {
  const { file, ...position } = locate(project, at, source);

  return idsIn(project, file, source)(offsetOf(source, position));
}
