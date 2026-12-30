import { rm } from "node:fs/promises";
import path from "node:path";
import { imageSize } from "image-size";
import { locate } from "../project/address.ts";
import { sourceFiles } from "../project/files.ts";
import { imageAt, imagesOf, isImage, publicFolder } from "../project/images.ts";
import { manifestOf, needsOf, type Change, type Project } from "../project/project.ts";
import { calledOf, type ImageData, type Result } from "../protocol.ts";
import { fileIn } from "../serve/files.ts";
import { isKept } from "../serve/images.ts";
import { pictureFile } from "../serve/pictures.ts";
import type { Module } from "../source/component.ts";
import { familyOf } from "../source/family.ts";
import { patchAlt, patchImage, quoted, sourceNamed, type Size } from "../source/image.ts";
import { insertTag, type Spot } from "../source/insert.ts";
import { importedNames, type Import } from "../source/jsx/import.ts";
import { fileOf } from "../source/location.ts";
import { namesIn } from "../source/names.ts";
import type { Patch } from "../source/patch.ts";
import { refuse } from "../source/refusal.ts";
import { AT, need, type Command } from "./command.ts";
import { extensionOf, pathIn } from "./copy.ts";
import { copyIn, editFile, read } from "./file.ts";
import { addImport, specifierFor } from "./imports.ts";
import { modulesOf, type Modules } from "./modules.ts";
import { withStyle } from "./styled.ts";

const FILE = "the image's path from the root, as image.list gives it";
const NAME =
  "an image kept by the canvas, to copy to `file` first. The project must not have that file yet";

const ALT = "what the image shows, for someone who cannot see it";

const TEMPLATES = [".tsx", ".jsx", ".ts", ".vue", ".svelte", ".astro"];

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

// Words JavaScript keeps, of those a file is likely to be called.
const RESERVED = new Set(["class", "default", "export", "function", "import", "new", "package"]);

// A name for the import of an image: `heroLarge` for `hero-large.png`.
function nameFor(file: string, isTaken: (name: string) => boolean): string {
  const words = path.parse(file).name.match(/[A-Za-z0-9]+/g) ?? [];
  const joined = words
    .map((word, at) => (at === 0 ? word[0]!.toLowerCase() : word[0]!.toUpperCase()) + word.slice(1))
    .join("");
  const isName = /^[a-z]/.test(joined);
  const name = isName ? joined + (RESERVED.has(joined) ? "Image" : "") : `image${joined}`;
  if (!isTaken(name)) return name;

  let count = 2;
  while (isTaken(`${name}${count}`)) count++;

  return `${name}${count}`;
}

// How a file names an image: `src` is the attribute as code, and `wanted` the
// import to add for it.
type Reference = { src: string; wanted?: Import };

async function importedAs(modules: Modules, into: Module, file: string) {
  for (const one of importedNames(into.program)) {
    if (one.exported !== "default") continue;
    if ((await modules.locate(into.file, one.from)) === file) return one.name;
  }

  return undefined;
}

const beside = (target: string, file: string) => {
  const relative = path.posix.relative(path.posix.dirname(target), file);

  return relative.startsWith(".") ? relative : `./${relative}`;
};

// The site serves its public folder as it is, so an image there is named by its
// address. Any other is imported, and the build then gives it an address.
async function referenceTo(
  project: Project,
  modules: Modules,
  into: Module,
  file: string,
): Promise<Reference> {
  const served = `${await publicFolder(project.root)}/`;
  if (file.startsWith(served)) return { src: `src="/${encodeURI(file.slice(served.length))}"` };
  // Vue's compiler turns a relative address into an import.
  if (familyOf(into.file) === "vue") return { src: `src="${beside(into.file, file)}"` };

  // These two import an image as a record of its address and size.
  const needs = needsOf(await manifestOf(project.root));
  const isRecord = "next" in needs || "astro" in needs;
  const srcOf = (name: string) => `src={${isRecord ? `${name}.src` : name}}`;

  const present = await importedAs(modules, into, file);
  if (present) return { src: srcOf(present) };

  const used = namesIn([into.program]);
  const name = nameFor(file, (one) => used.has(one) || hasWord(into.source, one));
  const from = await specifierFor(
    modules,
    await sourceFiles(project.root, ...TEMPLATES),
    into,
    file,
  );

  return { src: srcOf(name), wanted: { from, exported: "default", name } };
}

// Also in a template, which the script's own names leave out.
const hasWord = (source: string, name: string) =>
  new RegExp(`(?<![\\w$])${name.replaceAll("$", "\\$")}(?![\\w$])`).test(source);

const importing = (into: Module, patch: Patch, wanted: Import | undefined): Patch =>
  patch.ok && wanted
    ? addImport(into.file, { code: patch.code, select: patch.select! }, wanted, into)
    : patch;

const SPOTS: Spot[] = ["before", "after", "inside"];

type New = { at: string; spot: Spot; file: string; alt: string };

async function insertImage(project: Project, image: Blob, { at, spot, file, alt }: New) {
  const modules = modulesOf(project);
  const into = await modules.open(fileOf(at));
  const { src, wanted } = await referenceTo(project, modules, into, file);
  const size = await sizeOf(image);

  const isJsx = familyOf(into.file) === "jsx";
  const number = (name: string, value: number) =>
    isJsx ? `${name}={${value}}` : `${name}="${value}"`;
  const sides = size ? ` ${number("width", size.width)} ${number("height", size.height)}` : "";
  const write = (held: Project, attributes: string) =>
    editFile(
      held,
      into.file,
      (source) => {
        const tag = `<img ${src} alt=${quoted(alt)}${sides}${attributes} />`;

        return importing(into, insertTag(source, locate(held, at, source), tag, spot), wanted);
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
  does: "Adds an <img> that shows an image of the project, next to an element or as its last child, and returns its location as `at`. It gets the image's import and its size.",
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

// The images a file imports, by the name it gives each.
async function importedImages(modules: Modules, into: Module): Promise<Map<string, string>> {
  const images = new Map<string, string>();
  for (const { from, exported, name } of importedNames(into.program)) {
    const file = exported === "default" ? await modules.locate(into.file, from) : undefined;
    if (file && isImage(file)) images.set(name, file);
  }

  return images;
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
  const { src, wanted } = await referenceTo(project, modules, into, file);
  const size = await sizeOf(image);

  const images = await importedImages(modules, into);

  return editFile(
    project,
    into.file,
    (source) => {
      const place = locate(project, at, source);
      const described = alt === undefined ? undefined : patchAlt(source, place, alt);
      if (described && !described.ok) return described;

      const before = described?.code ?? source;
      const patch = patchImage(before, place, { src, size }, (name) => images.has(name));

      return dropping(importing(into, patch, wanted), sourceNamed(source, place).name);
    },
    [at],
  );
}

// The project's file at an address that a file states.
async function fileAt(project: Project, modules: Modules, into: Module, address: string) {
  if (!/^\/(?!\/)/.test(address)) return modules.locate(into.file, address);

  const [pathname = ""] = address.split(/[?#]/);

  return (await publicFolder(project.root)) + decodeURI(pathname);
}

export const imageGet: Command = {
  name: "image.get",
  does: "Reads which image of the project an <img> shows, as `file`, or null when it is none of them, and its alternative text as `alt`, or null when it states none. `fixed` says why image.set cannot change it.",
  params: { at: AT },
  reads: true,

  async run(project, params) {
    const at = need(params, "at");
    const modules = modulesOf(project);
    const into = await modules.open(fileOf(at));
    const place = locate(project, at, into.source);
    const images = await importedImages(modules, into);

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
  does: "Shows another image of the project in an <img>, or states what it shows. Its width stays, and its height follows the new image's shape.",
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
