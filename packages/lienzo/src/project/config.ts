import path from "node:path";
import { z } from "zod";

export const CONFIG = "lienzo.json";

// An env name as a shell exports it.
const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

const schema = z.strictObject({
  dev: z.string().trim().min(1).default("dev"),
  install: z.string().trim().min(1).optional(),
  env: z.array(z.string().regex(NAME, "is not an env name")).default([]),
});

// What lienzo.json says about running the project: the package script that
// serves it, the command that installs its dependencies, overriding the one
// its lockfile picks, and the env names it needs.
export type Config = z.infer<typeof schema>;

function problemOf(error: z.ZodError): string {
  const issue = error.issues[0]!;
  const field = issue.path.join(".");

  return field ? `${field}: ${issue.message}` : issue.message;
}

// The project's config, or the defaults when it has none. A config that does
// not parse, or names a field lienzo does not know, is an error rather than a
// default, so a typo never runs the wrong command.
export async function loadConfig(root: string): Promise<Config> {
  const file = Bun.file(path.join(root, CONFIG));
  if (!(await file.exists())) return schema.parse({});

  let json: unknown;
  try {
    json = JSON.parse(await file.text());
  } catch (error) {
    throw new Error(`${CONFIG} is not JSON: ${(error as Error).message}`);
  }

  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new Error(`${CONFIG}: ${problemOf(parsed.error)}`);

  return parsed.data;
}
