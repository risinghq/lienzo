import { rm } from "node:fs/promises";
import path from "node:path";
import { imageSize } from "image-size";
import { locate } from "../project/address.ts";
import { imageAt, imagesOf, isImage } from "../project/images.ts";
import type { Change, Project } from "../project/project.ts";
import { calledOf, type ImageData, type Result } from "../protocol.ts";
import { fileIn } from "../serve/files.ts";
import { isKept } from "../serve/images.ts";
import { pictureFile } from "../serve/pictures.ts";
import type { Module } from "../source/component.ts";
import { patchAlt, patchImage, quoted, sideIn, sourceNamed, type Size } from "../source/image.ts";
import { insertTag, type Spot } from "../source/insert.ts";
import type { Import } from "../source/jsx/import.ts";
import { tagAt } from "../source/language.ts";
import { fileOf } from "../source/location.ts";
import type { Patch } from "../source/patch.ts";
import { refuse } from "../source/refusal.ts";
import { AT, need, type Command } from "./command.ts";
import { extensionOf, pathIn } from "./copy.ts";
import { copyIn, editFile } from "./file.ts";
import { addImport } from "./imports.ts";
import { modulesOf } from "./modules.ts";
import { componentFor, fileAt, hasWord, importedImages, referenceTo } from "./reference.ts";
import { withStyle } from "./styled.ts";

const FILE = "the image's path from the root, as image.list gives it";
const NAME =
  "an image kept by the canvas, to copy to `file` first. The project must not have that file yet";

const ALT = "what the image shows, for someone who cannot see it";

// A large photo shrinks to the room it has. Tailwind's own reset does this.
const FITS = [
  { property: "max-width", value: "100%" },
  { property: "height", value: "auto" },
];

export const imageList: Command = {
  name: "image.list",
  does: "Lists the project's image files as `images`, and as `folder` the one where a new image goes.",
  params: {},
  reads: true,

  async run(project) {
    return { ok: true, changed: [], data: await imagesOf(project.root) };
  },
};

// Runs edits of several files as one step of the history.
async function asOneStep(project: Project, work: (one: Project) => Promise<Result>) {
  const changes: Change[] = [];
  const result = await work({ ...project, record: (made) => changes.push(...made) });
  if (result.ok && changes.length > 0) project.record?.(changes);

  return result;
}

// An image a person added at the canvas.
async function keptImage(project: Project, name: string): Promise<Blob | undefined> {
  if (await isKept(project, name)) return Bun.file((await pictureFile(project, name))!);

  return isImage(name) ? fileIn(project, name) : undefined;
}

async function copyKept(project: Project, name: string, wanted: string): Promise<Result> {
  if (project.staged) return refuse("a new image cannot be added in a list of calls");
  // An SVG can hold scripts, which run when its address is opened.
  if (project.guest && extensionOf(name) === ".svg") {
    return refuse("a guest cannot add an SVG to the project");
  }

  const content = await keptImage(project, name);
  if (!content) return refuse(`there is no image "${name}"`);

  const file = pathIn(project.root, wanted);
  if (file === undefined) return refuse(`${wanted} is not a path for a file of the project`);

  const extension = extensionOf(name);
  if (extensionOf(file) !== extension) {
    return refuse(`${file} must end in ${extension}, as ${calledOf(name)} does`);
  }

  return copyIn(project, file, content);
}

// Runs an edit that shows an image, after the image is in the project. A new
// one is taken out again when the edit is refused.
async function showing(
  project: Project,
  { file, name }: { file: string; name?: string },
  show: (one: Project) => Promise<Result>,
): Promise<Result> {
  if (name === undefined) return show(project);

  return asOneStep(project, async (one) => {
    const copied = await copyKept(one, name, file);
    if (!copied.ok) return copied;

    const undo = () => rm(path.join(project.root, file), { force: true });
    const shown = await show(one).catch(async (error: unknown) => {
      await undo();
      throw error;
    });
    if (!shown.ok) {
      await undo();
      return shown;
    }

    return { ...shown, changed: [...copied.changed, ...shown.changed] };
  });
}

// Undefined for a file that states no size, as an SVG may.
async function sizeOf(image: Blob): Promise<Size | undefined> {
  try {
    const { width, height, orientation = 1 } = imageSize(new Uint8Array(await image.arrayBuffer()));
    // A camera held upright writes the picture on its side.
    return orientation >= 5 ? { width: height, height: width } : { width, height };
  } catch {
    return undefined;
  }
}

function importing(into: Module, patch: Patch, ...wanted: (Import | undefined)[]): Patch {
  let done = patch;
  for (const one of wanted) {
    if (!done.ok) return done;
    if (one) done = addImport(into.file, { code: done.code, select: done.select! }, one, into);
  }

  return done;
}

const SPOTS: Spot[] = ["before", "after", "inside"];

type New = { at: string; spot: Spot; file: string; alt: string };

async function insertImage(project: Project, image: Blob, { at, spot, file, alt }: New) {
  const modules = modulesOf(project);
  const into = await modules.open(fileOf(at));
  const size = await sizeOf(image);

  // A component needs the size of its image, from an import or from its sides.
  const component = size && (await componentFor(project, into));
  const { picture, wanted } = await referenceTo(project, modules, into, file, {
    component: component !== undefined,
  });

  const attributes = [picture.src, `alt=${quoted(alt)}`];
  if (size && (!component || picture.isAddress)) {
    attributes.push(
      sideIn(into.file, "width", size.width),
      sideIn(into.file, "height", size.height),
    );
  }
  const opening = `<${component?.name ?? "img"} ${attributes.join(" ")}`;

  const write = (held: Project, style: string) =>
    editFile(
      held,
      into.file,
      (source) => {
        const added = insertTag(source, locate(held, at, source), `${opening}${style} />`, spot);

        return importing(into, added, component?.wanted, wanted);
      },
      [at],
    );
  if (project.tailwind) return write(project, "");

  const styled = await withStyle(project, into.file, FITS, write);

  // A file with no place for a style still takes the image.
  return styled.ok ? styled : write(project, "");
}

export const imageInsert: Command = {
  name: "image.insert",
  title: ({ file = "" }) => `Insert ${path.basename(file)}`,
  does: "Adds an image of the project next to an element or as its last child, and returns its location as `at`. It is an <img>, or the image component of Next or Astro where the project uses it. It gets the imports it needs and its size.",
  params: { at: AT, place: SPOTS.join(", "), file: FILE },
  optional: { alt: ALT, name: NAME },

  run(project, params) {
    const at = need(params, "at");
    const file = need(params, "file");
    const spot = SPOTS.find((one) => one === need(params, "place"));
    if (!spot) throw new Error(`place "${params.place}" is not one of ${SPOTS.join(", ")}`);

    return showing(project, { file, name: params.name }, async (one) => {
      const image = await imageAt(project.root, file);
      if (!image) return refuse(`${file} is no image of the project`);

      return insertImage(one, image, { at, spot, file, alt: params.alt ?? "" });
    });
  },
};

// Takes out the import of an image that nothing in the file names any more.
function withoutImport(source: string, name: string): { code: string; at: number; cut: number } {
  const line = new RegExp(
    `^[ \\t]*import ${name.replaceAll("$", "\\$")} from (["'])[^"'\\n]+\\1;?[ \\t]*\\n`,
    "m",
  ).exec(source);
  const at = line?.index ?? 0;
  const text = line?.[0] ?? "";
  const code = source.slice(0, at) + source.slice(at + text.length);

  return hasWord(code, name) ? { code: source, at: 0, cut: 0 } : { code, at, cut: text.length };
}

function dropping(patch: Patch, name: string | undefined): Patch {
  if (!patch.ok || name === undefined) return patch;
  const { code, at, cut } = withoutImport(patch.code, name);
  const select = patch.select?.map((offset) => (offset > at ? offset - cut : offset));

  return { ...patch, code, select };
}

const describeImage = (project: Project, at: string, alt: string) =>
  editFile(project, fileOf(at), (source) => patchAlt(source, locate(project, at, source), alt), [
    at,
  ]);

async function setImage(
  project: Project,
  image: Blob,
  { at, file, alt }: { at: string; file: string; alt?: string },
) {
  const modules = modulesOf(project);
  const into = await modules.open(fileOf(at));
  const tag = tagAt(into.source, locate(project, at, into.source));
  if (!tag.ok) return tag;

  const { picture, wanted } = await referenceTo(project, modules, into, file, {
    component: tag.image && tag.name !== "img",
  });
  const size = await sizeOf(image);
  const images = await importedImages(project, modules, into);

  return editFile(
    project,
    into.file,
    (source) => {
      const place = locate(project, at, source);
      const described = alt === undefined ? undefined : patchAlt(source, place, alt);
      if (described && !described.ok) return described;

      const before = described?.code ?? source;
      const patch = patchImage(before, place, { ...picture, size }, (name) => images.has(name));

      return dropping(importing(into, patch, wanted), sourceNamed(source, place).name);
    },
    [at],
  );
}

export const imageGet: Command = {
  name: "image.get",
  does: "Reads which image of the project an <img> or an image component of Next or Astro shows, as `file`, or null when it is none of them, and its alternative text as `alt`, or null when it states none. `fixed` says why image.set cannot change it.",
  params: { at: AT },
  reads: true,

  async run(project, params) {
    const at = need(params, "at");
    const modules = modulesOf(project);
    const into = await modules.open(fileOf(at));
    const place = locate(project, at, into.source);
    const images = await importedImages(project, modules, into);

    const trial = patchImage(into.source, place, { src: `src=""` }, (name) => images.has(name));
    const { address, name = "", alt } = sourceNamed(into.source, place);
    const file =
      address === undefined ? images.get(name) : await fileAt(project, modules, into, address);
    const isThere = file !== undefined && (await imageAt(project.root, file)) !== undefined;

    const data: ImageData = {
      file: isThere ? file : null,
      alt: alt ?? null,
      ...(!trial.ok && { fixed: trial.reason }),
    };

    return { ok: true, changed: [], data };
  },
};

export const imageSet: Command = {
  name: "image.set",
  title: ({ file }) => (file ? `Show ${path.basename(file)}` : "Describe an image"),
  does: "Shows another image of the project in an <img> or an image component of Next or Astro, or states what it shows. Its width stays, and its height follows the new image's shape.",
  params: { at: AT },
  optional: { file: FILE, name: NAME, alt: ALT },

  run(project, params) {
    const at = need(params, "at");
    const { file, name, alt } = params;
    if (file === undefined) return describeImage(project, at, need(params, "alt"));

    return showing(project, { file, name }, async (one) => {
      const image = await imageAt(project.root, file);
      if (!image) return refuse(`${file} is no image of the project`);

      return setImage(one, image, { at, file, alt });
    });
  },
};
