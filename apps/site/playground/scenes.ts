// What a playground opens with, by the `scene` in its address.
import type { Frame } from "../../../packages/lienzo/shell/src/state/frames.ts";
import type { PanelId } from "../../../packages/lienzo/shell/src/state/panel.ts";
import { leaveNotes } from "./notes.ts";
import { keepWhenAsked, writeVersions, VERSION_NAMES } from "./versions.ts";

export type Scene = {
  frames: Frame[];
  // What a screen too small for the canvas shows of it.
  small?: Frame[];

  panel?: PanelId;

  // Folds the side card and gives the pages the whole width.
  folded?: boolean;

  // The start of the element to select: its file, and text of its first line.
  selects?: { frame: string; file: string; text: string };

  // Changes the project before its pages are drawn.
  prepare?: () => void | Promise<void>;
};

const HOME: Frame = { id: "home", path: "/", width: 1280, height: 800 };
const PHONE: Frame = { id: "phone", path: "/", width: 390, height: 844 };
const STUDIO: Frame = { id: "studio", path: "/studio", width: 1280, height: 800 };

const HEADLINE = { file: "src/pages/Home.tsx", text: "<h1 " };

const versions: Frame[] = VERSION_NAMES.map((version, index) => ({
  ...PHONE,
  id: `version-${index}`,
  shows: { variation: "top", version },
  of: index === 0 ? undefined : "version-0",
}));

const SCENES = {
  shop: {
    frames: [HOME, PHONE],
    small: [PHONE],
    selects: { frame: HOME.id, ...HEADLINE },
  },
  lines: {
    frames: [PHONE, HOME],
    small: [PHONE],
    folded: true,
  },
  pages: { frames: [HOME, PHONE, STUDIO] },
  versions: {
    frames: versions,
    folded: true,
    prepare: () => {
      writeVersions();
      keepWhenAsked();
    },
  },
  notes: {
    frames: [STUDIO],
    small: [{ ...PHONE, path: "/studio#week", height: 440 }],
    panel: "notes",
    prepare: leaveNotes,
  },
} satisfies Record<string, Scene>;

export function sceneOf(address: string): Scene {
  const name = new URL(address).searchParams.get("scene") ?? "pages";

  return name in SCENES ? SCENES[name as keyof typeof SCENES] : SCENES.pages;
}
