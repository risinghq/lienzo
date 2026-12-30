import path from "node:path";
import { readNote } from "../project/notes.ts";
import type { Project } from "../project/project.ts";
import { calledOf, type NoteMessage } from "../protocol.ts";
import { fileIn } from "../serve/files.ts";
import { pictureFile } from "../serve/pictures.ts";
import { refuse } from "../source/refusal.ts";
import { need, type Command } from "./command.ts";
import { copyIn } from "./file.ts";
import { ID, idOf } from "./note.ts";

// Git and the package manager own what is in these.
const NOT_SOURCE = new Set([".git", "node_modules"]);

// The path from the root, or undefined when it is not one a copy may take.
function pathIn(root: string, file: string): string | undefined {
  const relative = path.relative(root, path.resolve(root, file)).split(path.sep).join("/");
  const names = relative.split("/");
  const isInside = relative !== "" && names[0] !== ".." && !path.isAbsolute(relative);

  return isInside && !names.some((name) => NOT_SOURCE.has(name)) ? relative : undefined;
}

function extensionOf(name: string): string {
  const extension = path.extname(name).toLowerCase();

  return extension === ".jpeg" ? ".jpg" : extension;
}

type Attached = { content: Blob; called: string };

async function attached(
  project: Project,
  thread: NoteMessage[],
  name: string,
): Promise<Attached | undefined> {
  if (thread.some(({ files }) => files?.includes(name))) {
    const content = await fileIn(project, name);

    return content && { content, called: calledOf(name) };
  }
  if (!thread.some(({ images }) => images?.includes(name))) return undefined;

  const image = await pictureFile(project, name);

  return image === undefined ? undefined : { content: Bun.file(image), called: name };
}

export const noteCopy: Command = {
  name: "note.copy",
  title: ({ file }) => `Add ${file}`,
  does: "Copies an image or a file from a note's thread into the project as a new file, byte for byte, so that a page can show it or link to it. The extension stays the same.",
  params: {
    id: ID,
    name: "the image or file, as `images` or `files` in the thread names it",
    file: "the new file's path from the root, such as public/menu.pdf",
  },

  async run(project, params) {
    // A file such as a config runs on the developer's machine once it is there.
    if (project.guest) return refuse("a guest cannot copy files into the project");

    const { id, thread } = await readNote(project, idOf(params));
    const name = need(params, "name");
    const found = await attached(project, thread, name);
    if (!found) return refuse(`note ${id} has no image or file "${name}"`);

    const wanted = need(params, "file");
    const file = pathIn(project.root, wanted);
    if (file === undefined) return refuse(`${wanted} is not a path for a file of the project`);

    const extension = extensionOf(found.called);
    if (extensionOf(file) !== extension) {
      return refuse(`${file} must end in ${extension || "no extension"}, as ${found.called} does`);
    }

    return copyIn(project, file, found.content);
  },
};
