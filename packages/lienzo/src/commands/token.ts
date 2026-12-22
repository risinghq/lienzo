import { sourceFiles } from "../project/files.ts";
import type { Project } from "../project/project.ts";
import type { TokenData } from "../protocol.ts";
import { patchToken, tokens } from "../source/tokens.ts";
import { need, type Command } from "./command.ts";
import { editFile, read } from "./file.ts";

async function declared(project: Project): Promise<TokenData[]> {
  const found: TokenData[] = [];

  for (const file of await sourceFiles(project.root, ".css")) {
    const { source } = await read(project, file);

    for (const token of tokens(file, source)) {
      found.push({ name: token.name, value: token.value, file });
    }
  }

  return found;
}

export const tokenList: Command = {
  name: "token.list",
  does: "Lists the design tokens: the variables the stylesheets declare in @theme and :root.",
  params: {},
  reads: true,

  async run(project) {
    return { ok: true, changed: [], data: await declared(project) };
  },
};

export const tokenSet: Command = {
  name: "token.set",
  does: "Sets the value of a design token where a stylesheet declares it.",
  params: { name: "the token, for example --color-brand", value: "the new value" },
  optional: { file: "the stylesheet, when more than one declares the token" },

  async run(project, params) {
    const name = need(params, "name");
    const value = need(params, "value");

    const holders = (await declared(project))
      .filter((token) => token.name === name)
      .map((token) => token.file)
      .filter((file) => params.file === undefined || file === params.file);
    const files = [...new Set(holders)];

    if (files.length === 0) {
      const where = params.file ?? "any stylesheet";
      return { ok: false, reason: `no token ${name} in ${where}` };
    }
    if (files.length > 1) {
      return { ok: false, reason: `${name} is declared in ${files.join(" and ")}; pass file` };
    }

    const file = files[0]!;

    return editFile(project, file, (source) => patchToken(file, source, name, value));
  },
};
