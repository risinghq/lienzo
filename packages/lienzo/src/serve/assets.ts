import path from "node:path";
import { bridgeScript } from "../bridge/script.ts";
import { status } from "./http.ts";

const SHELL = path.resolve(import.meta.dir, "../../dist/shell");

// A file of the built canvas. The shell is one page, so an unknown path gets it.
export async function shellFile(relative: string): Promise<Response> {
  const wanted = path.join(SHELL, relative);
  const isInside = !path.relative(SHELL, wanted).startsWith("..");
  const isFound = isInside && relative !== "" && (await Bun.file(wanted).exists());
  const served = Bun.file(isFound ? wanted : path.join(SHELL, "index.html"));

  if (!(await served.exists())) {
    return status(503, "The canvas is not built. Run `bun run build` in lienzo.");
  }

  return new Response(served, { headers: { "content-type": served.type } });
}

export const bridgeFile = async () =>
  new Response(await bridgeScript(), { headers: { "content-type": "text/javascript" } });
