import "./globals.ts";
import { loadProject } from "../../../../packages/lienzo/src/project/project.ts";
import { ROOT } from "./project.ts";

// The project as lienzo opens it. The canvas and the pages share its elements'
// ids.
export const opened = await loadProject(ROOT);
