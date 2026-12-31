import path from "node:path";
import { sourceFiles } from "../project/files.ts";
import { isImage, publicFolder } from "../project/images.ts";
import { manifestOf, needsOf, type Project } from "../project/project.ts";
import type { Module } from "../source/component.ts";
import { familyOf } from "../source/family.ts";
import type { ImageTag } from "../source/image-tag.ts";
import type { Picture } from "../source/image.ts";
import { importedNames, type Import } from "../source/jsx/import.ts";
import { namesIn } from "../source/names.ts";
import { specifierFor } from "./imports.ts";
import type { Modules } from "./modules.ts";

const TEMPLATES = [".tsx", ".jsx", ".ts", ".vue", ".svelte", ".astro"];

// Words JavaScript keeps, of those a file is likely to be called.
const RESERVED = new Set(["class", "default", "export", "function", "import", "new", "package"]);

// Whether the code holds a name. A template does too, which the script's own
// names leave out.
export const hasWord = (source: string, name: string) =>
  new RegExp(`(?<![\\w$])${name.replaceAll("$", "\\$")}(?![\\w$])`).test(source);

function freeName(name: string, isTaken: (name: string) => boolean): string {
  if (!isTaken(name)) return name;

  let count = 2;
  while (isTaken(`${name}${count}`)) count++;

  return `${name}${count}`;
}

// A name for the import of an image: `heroLarge` for `hero-large.png`.
function nameFor(file: string): string {
  const words = path.parse(file).name.match(/[A-Za-z0-9]+/g) ?? [];
  const joined = words
    .map((word, at) => (at === 0 ? word[0]!.toLowerCase() : word[0]!.toUpperCase()) + word.slice(1))
    .join("");
  if (!/^[a-z]/.test(joined)) return `image${joined}`;

  return RESERVED.has(joined) ? `${joined}Image` : joined;
}

// The project's file an import names. One from "/" is in the folder the site
// serves, whatever address the site itself is under.
async function fileNamed(project: Project, modules: Modules, into: Module, from: string) {
  return from.startsWith("/")
    ? (await publicFolder(project.root)) + from
    : modules.locate(into.file, from);
}

// The images a file imports, by the name it gives each.
export async function importedImages(
  project: Project,
  modules: Modules,
  into: Module,
): Promise<Map<string, string>> {
  const images = new Map<string, string>();
  for (const { from, exported, name } of importedNames(into.program)) {
    if (exported !== "default") continue;
    const file = await fileNamed(project, modules, into, from);
    if (file && isImage(file)) images.set(name, file);
  }

  return images;
}

function decoded(address: string): string | undefined {
  try {
    return decodeURI(address);
  } catch {
    return undefined;
  }
}

// The project's file at an address that a file states.
export async function fileAt(project: Project, modules: Modules, into: Module, address: string) {
  if (!/^\/(?!\/)/.test(address)) return modules.locate(into.file, address);

  const [stated = ""] = address.split(/[?#]/);
  const { base = "/" } = project;
  // Vue's compiler adds the base to an address.
  const isUnder = familyOf(into.file) !== "vue" && stated.startsWith(base);
  const pathname = decoded(isUnder ? `/${stated.slice(base.length)}` : stated);

  return pathname && (await publicFolder(project.root)) + pathname;
}

const beside = (target: string, file: string) => {
  const relative = path.posix.relative(path.posix.dirname(target), file);

  return relative.startsWith(".") ? relative : `./${relative}`;
};

// How a file names an image: the picture its tag takes, and the import to add
// for it.
type Reference = { picture: Picture; wanted?: Import };

const addressed = (address: string): Reference => ({
  picture: { src: `src="${address}"`, isAddress: true },
});

// The formats Next makes a blurred preview of, when it imports one.
const BLURS = /\.(png|jpe?g|webp|avif)$/i;

// The site serves its public folder as it is, so an image there is named by its
// address. Any other is imported, and the build then gives it an address. An
// image component takes the import whole, and reads the size from it.
export async function referenceTo(
  project: Project,
  modules: Modules,
  into: Module,
  file: string,
  { component }: { component: boolean },
): Promise<Reference> {
  const family = familyOf(into.file);
  const needs = needsOf(await manifestOf(project.root));
  const { base = "/" } = project;

  const folder = await publicFolder(project.root);
  const served = file.startsWith(`${folder}/`) ? file.slice(folder.length + 1) : undefined;
  if (served !== undefined) {
    if (base === "/" || family === "vue") return addressed(`/${encodeURI(served)}`);
    if ("astro" in needs) return addressed(base + encodeURI(served));
  }
  // Vue's compiler turns a relative address into an import.
  if (family === "vue") return addressed(beside(into.file, file));

  // These two import an image as a record of its address and size.
  const isRecord = "next" in needs || "astro" in needs;
  const pictureOf = (name: string): Picture => ({
    src: `src={${isRecord && !component ? `${name}.src` : name}}`,
    blurs: BLURS.test(file),
  });

  const images = await importedImages(project, modules, into);
  const present = [...images].find(([, one]) => one === file)?.[0];
  if (present) return { picture: pictureOf(present) };

  const used = namesIn([into.program]);
  const name = freeName(nameFor(file), (one) => used.has(one) || hasWord(into.source, one));
  // Vite puts the base before the address of a public file that code imports.
  const from =
    served === undefined
      ? await specifierFor(modules, await sourceFiles(project.root, ...TEMPLATES), into, file)
      : `/${served}`;

  return { picture: pictureOf(name), wanted: { from, exported: "default", name } };
}

const COMPONENTS: Record<ImageTag, Import & { other: string }> = {
  next: { from: "next/image", exported: "default", name: "Image", other: "NextImage" },
  astro: { from: "astro:assets", exported: "Image", name: "Image", other: "AstroImage" },
};

async function mentions(project: Project, module: string): Promise<boolean> {
  const files = await sourceFiles(project.root, ...TEMPLATES);
  const sources = await Promise.all(
    files.map((file) => Bun.file(path.join(project.root, file)).text()),
  );

  return sources.some((source) => source.includes(`"${module}"`) || source.includes(`'${module}'`));
}

// The framework's image component for a file, with the import to add when the
// file lacks it. Only a project that uses the component somewhere gets it:
// Next refuses to draw one where the site's settings do not allow for it.
export async function componentFor(
  project: Project,
  into: Module,
): Promise<{ name: string; wanted?: Import } | undefined> {
  const family = familyOf(into.file);
  const isNext = family === "jsx" && "next" in needsOf(await manifestOf(project.root));
  const tag = family === "astro" ? "astro" : isNext ? "next" : undefined;
  if (!tag) return undefined;

  const { other, ...known } = COMPONENTS[tag];
  const present = importedNames(into.program).find(
    ({ from, exported }) => from === known.from && exported === known.exported,
  );
  if (present) return { name: present.name };
  if (!(await mentions(project, known.from))) return undefined;

  const used = namesIn([into.program]);
  const isTaken = (one: string) => used.has(one);
  const name = isTaken(known.name) ? freeName(other, isTaken) : known.name;

  return { name, wanted: { ...known, name } };
}
