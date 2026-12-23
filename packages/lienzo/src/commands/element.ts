import type { ElementData, PlacesData } from "../protocol.ts";
import { insertElement, openingsOf, wrapElement, type Spot } from "../source/insert.ts";
import { tagAt } from "../source/language.ts";
import { formatLocation, parseLocation, type Location } from "../source/location.ts";
import {
  duplicateElement,
  moveElement,
  placesOf,
  removeElement,
  type Place,
} from "../source/structure.ts";
import { AT, need, type Command } from "./command.ts";
import { edit, open, read } from "./file.ts";
import { placeComponent } from "./place.ts";

export const elementRemove: Command = {
  name: "element.remove",
  does: "Removes an element from source, with its lines when it stands alone on them.",
  params: { at: AT },

  run(project, params) {
    return edit(project, need(params, "at"), removeElement);
  },
};

const SIDES = ["before", "after", "inside", "earlier", "later"] as const;

// `before`, `after` and `inside` take the element `to`; `earlier` and `later`
// step past the neighbour.
function placeOf(side: string, to: string | undefined): Place {
  if (side === "before" || side === "after" || side === "inside") {
    if (to === undefined) throw new Error(`place "${side}" needs the element "to"`);
    return { side, to: parseLocation(to) };
  }
  if (side === "earlier" || side === "later") return { side };

  throw new Error(`place "${side}" is not one of ${SIDES.join(", ")}`);
}

export const elementMove: Command = {
  name: "element.move",
  does: "Moves an element past a sibling, or anywhere else in its file, and returns its new location as `at`.",
  params: { at: AT, place: SIDES.join(", ") },
  optional: { to: "location of the element to move before, after or inside, as its last child" },

  run(project, params) {
    const place = placeOf(need(params, "place"), params.to);

    return edit(project, need(params, "at"), (source, location) =>
      moveElement(source, location, place),
    );
  },
};

const placesData = (places: { beside: Location[]; inside: Location[] }): PlacesData => ({
  beside: places.beside.map(formatLocation),
  inside: places.inside.map(formatLocation),
});

export const elementPlaces: Command = {
  name: "element.places",
  does: "Lists the elements that element.move can put an element beside, and those it can put it inside.",
  params: { at: AT },
  reads: true,

  async run(project, params) {
    const { location, source } = await open(project, need(params, "at"));

    const places = placesOf(source, location);
    if (!places.ok) return places;

    return { ok: true, changed: [], data: placesData(places) };
  },
};

const TAG = "an HTML tag the page draws, such as div or section";

export const elementWrap: Command = {
  name: "element.wrap",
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
    const openings = openingsOf(file, (await read(project, file)).source);
    if (!openings.ok) return openings;

    return { ok: true, changed: [], data: placesData(openings) };
  },
};

export const elementDuplicate: Command = {
  name: "element.duplicate",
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
