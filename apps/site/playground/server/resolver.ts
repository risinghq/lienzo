// Finds the file an import names, for a project whose imports are relative.
import path from "path-browserify";
import { has } from "./files.ts";

const ENDINGS = ["", ".tsx", ".ts"];

export class ResolverFactory {
  async resolveFileAsync(from: string, specifier: string): Promise<{ path?: string }> {
    if (!specifier.startsWith(".")) return {};

    const named = path.join(path.dirname(from), specifier);

    return { path: ENDINGS.map((ending) => named + ending).find(has) };
  }
}
