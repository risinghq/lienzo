import type { ElementData, PlacesData } from "../protocol.ts";
import { insertElement, wrapElement, type Spot } from "../source/insert.ts";
import { tagAt } from "../source/language.ts";
import { formatLocation, parseLocation } from "../source/location.ts";
import {
  duplicateElement,
  moveElement,
  placesOf,
  removeElement,
  type Place,
} from "../source/structure.ts";
import { AT, need, type Command } from "./command.ts";
import { edit, open } from "./file.ts";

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

export const elementPlaces: Command = {
  name: "element.places",
  does: "Lists the elements that element.move can put an element beside, and those it can put it inside.",
  params: { at: AT },
  reads: true,

  async run(project, params) {
    const { location, source } = await open(project, need(params, "at"));

    const places = placesOf(source, location);
    if (!places.ok) return places;

    const data: PlacesData = {
      beside: places.beside.map(formatLocation),
      inside: places.inside.map(formatLocation),
    };

    return { ok: true, changed: [], data };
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
  does: "Adds an empty element next to an element or as its last child, and returns its location as `at`.",
  params: { at: AT, tag: TAG, place: SPOTS.join(", ") },

  run(project, params) {
    const tag = need(params, "tag");
    const spot = spotOf(need(params, "place"));

    return edit(project, need(params, "at"), (source, location) =>
      insertElement(source, location, tag, spot),
    );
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
