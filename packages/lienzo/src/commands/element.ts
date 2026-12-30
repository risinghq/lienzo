import { addressesIn, find, locate } from "../project/address.ts";
import type { Project } from "../project/project.ts";
import type { ElementData, PlacesData, WhereData } from "../protocol.ts";
import { insertElement, openingsOf, wrapElement, type Spot } from "../source/insert.ts";
import { tagAt } from "../source/language.ts";
import { fileOf, formatLocation } from "../source/location.ts";
import { refuse } from "../source/refusal.ts";
import {
  duplicateElement,
  moveElement,
  placesOf,
  removeElement,
  type Place,
  type Places,
} from "../source/structure.ts";
import { AT, need, type Command } from "./command.ts";
import { edit, exists, open, read } from "./file.ts";
import { placeComponent } from "./place.ts";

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

export const elementRemove: Command = {
  name: "element.remove",
  title: () => "Remove element",
  does: "Removes an element from source, with its lines when it stands alone on them.",
  params: { at: AT },

  run(project, params) {
    return edit(project, need(params, "at"), removeElement);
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

const placeIn = (project: Project, source: string, aim: Aim): Place =>
  "to" in aim ? { side: aim.side, to: locate(project, aim.to, source) } : aim;

export const elementMove: Command = {
  name: "element.move",
  title: ({ place }) => `Move element ${place}`,
  does: "Moves an element past a sibling, or anywhere else in its file, and returns its new address as `at`.",
  params: { at: AT, place: SIDES.join(", ") },
  optional: { to: "address of the element to move before, after or inside, as its last child" },

  async run(project, params) {
    const at = need(params, "at");
    const aim = aimOf(need(params, "place"), params.to);
    // The text of one file cannot place an id of another.
    if ("to" in aim && fileOf(aim.to) !== fileOf(at)) {
      return refuse(`an element moves within its file; ${fileOf(aim.to)} is another`);
    }

    return edit(project, at, (source, location) =>
      moveElement(source, location, placeIn(project, source, aim)),
    );
  },
};

function placesData(project: Project, file: string, source: string, places: Places): PlacesData {
  const address = addressesIn(project, file, source);

  return { beside: places.beside.map(address), inside: places.inside.map(address) };
}

export const elementPlaces: Command = {
  name: "element.places",
  does: "Lists the elements that element.move can put an element beside, and those it can put it inside.",
  params: { at: AT },
  reads: true,

  async run(project, params) {
    const { location, source } = await open(project, need(params, "at"));

    const places = placesOf(source, location);
    if (!places.ok) return places;

    return {
      ok: true,
      changed: [],
      data: placesData(project, location.file, source, places),
    };
  },
};

const TAG = "an HTML tag the page draws, such as div or section";

export const elementWrap: Command = {
  name: "element.wrap",
  title: ({ tag }) => `Wrap element in ${tag}`,
  does: "Puts an element inside a new element and returns the new one's location as `at`.",
  params: { at: AT, tag: TAG },

  run(project, params) {
    const tag = need(params, "tag");

    return edit(project, need(params, "at"), (source, location) =>
      wrapElement(source, location, tag),
    );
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
  does: "Adds an element or one of the project's components next to an element or as its last child, and returns its location as `at`. A component gets its import, and a value for each prop it requires.",
  params: { at: AT, tag: `${TAG}, or a component's name`, place: SPOTS.join(", ") },
  optional: {
    from: "the file that exports the component, as component.list gives it. JSX only",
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
  title: () => "Duplicate element",
  does: "Copies an element right after itself and returns the copy's location as `at`.",
  params: { at: AT },

  run(project, params) {
    return edit(project, need(params, "at"), duplicateElement);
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
    };

    return { ok: true, changed: [], data };
  },
};
