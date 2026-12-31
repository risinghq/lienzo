import { addressesIn, find, idOf, locate } from "../project/address.ts";
import type { Project } from "../project/project.ts";
import type { ElementData, PlacesData, Result, WhereData } from "../protocol.ts";
import { insertElement, openingsOf, wrapElements, type Spot } from "../source/insert.ts";
import { tagAt } from "../source/language.ts";
import { fileOf, formatLocation, type Location } from "../source/location.ts";
import type { Patch } from "../source/patch.ts";
import { refuse } from "../source/refusal.ts";
import {
  copyElements,
  duplicateElements,
  moveElements,
  placesOf,
  removeElements,
  type Place,
  type Places,
} from "../source/structure.ts";
import { AT, elementsIn, need, WITH, type Command, type Params } from "./command.ts";
import { edit, editTogether, exists, open, openTogether, read } from "./file.ts";
import { placeComponent } from "./place.ts";
import { propertiesIn, withStyle } from "./styled.ts";

export const elementWhere: Command = {
  name: "element.where",
  does: "Tells the file:line:column an element stands at now, as `place`, or null when it is gone.",
  params: { at: AT },
  reads: true,

  async run(project, params) {
    const at = need(params, "at");
    const answer = (place: string | null) => {
      const data: WhereData = { place };
      return { ok: true as const, changed: [], data };
    };
    if (!(await exists(project, fileOf(at)))) return answer(null);

    const { source } = await read(project, fileOf(at));
    const found = find(project, at, source);

    return answer(found ? formatLocation(found) : null);
  },
};

// What a title calls the elements a command takes.
function nounOf(params: Params): string {
  const { length } = elementsIn(params);

  return length === 1 ? "element" : `${length} elements`;
}

export const elementRemove: Command = {
  name: "element.remove",
  title: (params) => `Remove ${nounOf(params)}`,
  does: "Removes elements from source, with their lines when they stand alone on them.",
  params: { at: AT },
  optional: { with: WITH },

  async run(project, params) {
    return editTogether(project, elementsIn(params), removeElements);
  },
};

const SIDES = ["before", "after", "inside", "earlier", "later"] as const;

type Aim = { side: "before" | "after" | "inside"; to: string } | { side: "earlier" | "later" };

// `before`, `after` and `inside` take the element `to`; `earlier` and `later`
// step past the neighbour.
function aimOf(side: string, to: string | undefined): Aim {
  if (side === "before" || side === "after" || side === "inside") {
    if (to === undefined) throw new Error(`place "${side}" needs the element "to"`);
    return { side, to };
  }
  if (side === "earlier" || side === "later") return { side };

  throw new Error(`place "${side}" is not one of ${SIDES.join(", ")}`);
}

// Runs an edit that puts elements at the place `side` and `to` name.
async function putAt(
  project: Project,
  params: Params,
  side: string,
  put: (source: string, places: Location[], place: Place) => Patch,
): Promise<Result> {
  const elements = elementsIn(params);
  const aim = aimOf(side, params.to);
  if (!("to" in aim)) {
    return editTogether(project, elements, (source, places) => put(source, places, aim));
  }

  // The text of one file cannot place an id of another.
  if (fileOf(aim.to) !== fileOf(elements[0]!)) {
    return refuse(`an element moves within its file; ${fileOf(aim.to)} is another`);
  }

  return editTogether(project, elements, (source, places) =>
    put(source, places, { side: aim.side, to: locate(project, aim.to, source) }),
  );
}

export const elementMove: Command = {
  name: "element.move",
  title: (params) => `Move ${nounOf(params)} ${params.place}`,
  does: "Moves elements past a sibling, or anywhere else in their file, where they stand next to each other in source order. Returns the new address of the first as `at` and of the others as `with`.",
  params: { at: AT, place: SIDES.join(", ") },
  optional: {
    with: WITH,
    to: "address of the element to move before, after or inside, as its last children",
  },

  async run(project, params) {
    return putAt(project, params, need(params, "place"), moveElements);
  },
};

function placesData(project: Project, file: string, source: string, places: Places): PlacesData {
  const address = addressesIn(project, file, source);

  return { beside: places.beside.map(address), inside: places.inside.map(address) };
}

export const elementPlaces: Command = {
  name: "element.places",
  does: "Lists the elements that element.move can put elements beside, and those it can put them inside.",
  params: { at: AT },
  optional: { with: WITH },
  reads: true,

  async run(project, params) {
    const elements = elementsIn(params);
    const { locations, source } = await openTogether(project, elements);

    const places = placesOf(source, locations);
    if (!places.ok) return places;

    return {
      ok: true,
      changed: [],
      data: placesData(project, fileOf(elements[0]!), source, places),
    };
  },
};

const TAG = "an HTML tag the page draws, such as div or section";

export const elementWrap: Command = {
  name: "element.wrap",
  title: (params) => `Wrap ${nounOf(params)} in ${params.tag}`,
  does: "Puts elements inside a new element, which takes the place of the first of them, and returns the address of the new one as `at`.",
  params: { at: AT, tag: TAG },
  optional: {
    with: WITH,
    style:
      'the CSS the new element starts with, as a JSON object such as {"display":"flex","gap":"8px"}. It is written as Tailwind classes, or as a rule in the own style block of the file or the CSS module it imports',
  },

  async run(project, params) {
    const tag = need(params, "tag");
    const { file, locations } = await openTogether(project, elementsIn(params));
    const { source } = await read(project, file);
    // A rule written above the elements changes their lines, and an id stays.
    const elements = locations.map((at) => idOf(project, formatLocation(at), source));

    const wrapIn = (into: Project, attributes: string) =>
      editTogether(into, elements, (text, places) => wrapElements(text, places, tag, attributes));

    return params.style === undefined
      ? wrapIn(project, "")
      : withStyle(project, fileOf(elements[0]!), propertiesIn(params.style), wrapIn);
  },
};

const SPOTS = ["before", "after", "inside"] as const;

function spotOf(spot: string): Spot {
  if ((SPOTS as readonly string[]).includes(spot)) return spot as Spot;

  throw new Error(`place "${spot}" is not one of ${SPOTS.join(", ")}`);
}

export const elementInsert: Command = {
  name: "element.insert",
  title: ({ tag }) => `Insert ${tag}`,
  does: "Adds an element or a component next to an element or as its last child, and returns its location as `at`. A component gets its import, and a value for each prop it requires.",
  params: { at: AT, tag: `${TAG}, or a component's name`, place: SPOTS.join(", ") },
  optional: {
    from: "the file that exports the component, as component.list gives it, or the module of a package, as component.installed does",
    text: "the text the new HTML element holds",
  },

  run(project, params) {
    const at = need(params, "at");
    const tag = need(params, "tag");
    const spot = spotOf(need(params, "place"));
    if (params.from !== undefined) return placeComponent(project, at, spot, tag, params.from);

    return edit(project, at, (source, location) =>
      insertElement(source, location, tag, spot, params.text),
    );
  },
};

export const elementOpenings: Command = {
  name: "element.openings",
  does: "Lists the elements of a file that element.insert can put a new one beside, and those it can put it inside.",
  params: { file: "a source file, relative to the root" },
  reads: true,

  async run(project, params) {
    const file = need(params, "file");
    const { source } = await read(project, file);
    const openings = openingsOf(file, source);
    if (!openings.ok) return openings;

    return { ok: true, changed: [], data: placesData(project, file, source, openings) };
  },
};

export const elementDuplicate: Command = {
  name: "element.duplicate",
  title: (params) => `Duplicate ${nounOf(params)}`,
  does: "Copies elements, by default right after the last of those that are siblings, and returns the address of the first copy as `at` and of the others as `with`.",
  params: { at: AT },
  optional: {
    with: WITH,
    place: `where the copies go instead: ${SPOTS.join(", ")}`,
    to: "address of the element the copies go before, after or inside, with place",
  },

  async run(project, params) {
    if (params.place === undefined) {
      return editTogether(project, elementsIn(params), duplicateElements);
    }

    return putAt(project, params, spotOf(params.place), copyElements);
  },
};

export const elementGet: Command = {
  name: "element.get",
  does: "Reads an element from source: its tag, its class list and its text.",
  params: { at: AT },
  reads: true,

  async run(project, params) {
    const { location, source } = await open(project, need(params, "at"));

    const tag = tagAt(source, location);
    if (!tag.ok) return tag;

    const classes = tag.classes(project.classAttribute);

    const data: ElementData = {
      tag: tag.name,
      classes: classes.ok ? classes.value : null,
      text: tag.text.ok ? tag.text.value.trim() : null,
      ...(tag.image && { image: true }),
    };

    return { ok: true, changed: [], data };
  },
};
