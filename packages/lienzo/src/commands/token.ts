import { sourceFiles } from "../project/files.ts";
import type { Project } from "../project/project.ts";
import type { TokenData } from "../protocol.ts";
import { patchToken, tokens } from "../source/tokens.ts";
import { need, type Command } from "./command.ts";
import { editFile, read } from "./file.ts";

export async function declared(project: Project): Promise<TokenData[]> {
  const found: TokenData[] = [];

  for (const file of await sourceFiles(project.root, ".css")) {
    const { source } = await read(project, file);

    for (const token of tokens(file, source)) {
      const { name, value, theme } = token;
      found.push({ name, value, file, ...(theme !== undefined && { theme }) });
    }
  }

  // A theme gives a token another value. A variable only a theme sets is none.
  const names = new Set(found.filter(({ theme }) => theme === undefined).map(({ name }) => name));

  return found.filter(({ name }) => names.has(name));
}

export const tokenList: Command = {
  name: "token.list",
  does: "Lists the design tokens: the variables the stylesheets declare in @theme and :root, and the value each theme, such as .dark, gives them.",
  params: {},
  reads: true,

  async run(project) {
    return { ok: true, changed: [], data: await declared(project) };
  },
};

export const tokenSet: Command = {
  name: "token.set",
  title: ({ name, value }) => `Set ${name} to ${value}`,
  does: "Sets the value of a design token where a stylesheet declares it, for one theme when `theme` names it. A theme that gives the token no value gets one.",
  params: { name: "the token, for example --color-brand", value: "the new value" },
  optional: {
    file: "the stylesheet, when more than one declares the token",
    theme: "the theme whose value to set, as token.list names it",
  },

  async run(project, params) {
    const name = need(params, "name");
    const value = need(params, "value");

    const { theme } = params;

    const all = await declared(project);
    const filesOf = (tokens: TokenData[]) => [
      ...new Set(
        tokens
          .map(({ file }) => file)
          .filter((file) => params.file === undefined || file === params.file),
      ),
    ];
    const bases = all.filter((token) => token.name === name && token.theme === undefined);
    if (bases.length === 0) return { ok: false, reason: `no token ${name} in any stylesheet` };

    let files = filesOf(all.filter((token) => token.name === name && token.theme === theme));
    if (files.length === 0 && theme !== undefined) {
      const holding = filesOf(all.filter((token) => token.theme === theme));
      const beside = holding.filter((file) => bases.some((base) => base.file === file));
      files = beside.length > 0 ? beside : holding;
    }

    if (files.length === 0) {
      const what = theme === undefined ? `no token ${name}` : `no values for the theme ${theme}`;
      return { ok: false, reason: `${what} in ${params.file ?? "any stylesheet"}` };
    }
    if (files.length > 1) {
      return { ok: false, reason: `${name} is declared in ${files.join(" and ")}; pass file` };
    }

    const file = files[0]!;

    return editFile(project, file, (source) => patchToken(file, source, name, value, params.theme));
  },
};
