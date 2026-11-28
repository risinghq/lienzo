import path from "node:path";
import { z } from "zod";

export const CONFIG = "lienzo.json";

// An env name as a shell exports it.
const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

// What whoever supplies a value reads: what the value is, and where to get it.
const needed = z.strictObject({
  description: z.string().trim().min(1),
  docs: z.url({ protocol: /^https?$/ }).optional(),
});

const schema = z.strictObject({
  dev: z.string().trim().min(1).default("dev"),
  install: z.string().trim().min(1).optional(),
  env: z.record(z.string().regex(NAME, "is not an env name"), needed).default({}),
});

// What lienzo.json says about running the project: the package script that
// serves it, the command that installs its dependencies, overriding the one
// its lockfile picks, and the env values it needs.
export type Config = z.infer<typeof schema>;

function problemOf(error: z.ZodError): string {
  const issue = error.issues[0]!;
  const field = issue.path.join(".");
  // A record key's own message sits one level down.
  const message = issue.code === "invalid_key" ? issue.issues[0]!.message : issue.message;

  return field ? `${field}: ${message}` : message;
}

// The config a lienzo.json's text holds. A config that does not parse, or
// names a field lienzo does not know, is an error rather than a default, so a
// typo never runs the wrong command.
export function parseConfig(text: string): Config {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    throw new Error(`${CONFIG} is not JSON: ${(error as Error).message}`);
  }

  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new Error(`${CONFIG}: ${problemOf(parsed.error)}`);

  return parsed.data;
}

// The project's config, or the defaults when it has none.
export async function loadConfig(root: string): Promise<Config> {
  const file = Bun.file(path.join(root, CONFIG));

  return (await file.exists()) ? parseConfig(await file.text()) : schema.parse({});
}
