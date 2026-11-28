import path from "node:path";
import { z } from "zod";

export const CONFIG = "lienzo.json";

// An env name as a shell exports it.
const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

const needed = z.strictObject({
  description: z.string().trim().min(1),
  docs: z.url({ protocol: /^https?$/ }).optional(),
});

// One interaction, addressed by the stamp of the element it acts on
// (`file:line:column`, as `data-lz` holds it), so a flow survives restyling.
// A component rendered in a list stamps many elements alike, and `nth` picks
// one by its index among them in document order.
const target = { at: z.string().min(1), nth: z.number().int().min(0).optional() };
const step = z.discriminatedUnion("do", [
  z.strictObject({ do: z.enum(["click", "hover"]), ...target }),
  z.strictObject({ do: z.literal("fill"), ...target, value: z.string() }),
  z.strictObject({ do: z.literal("press"), ...target, key: z.string().min(1) }),
]);

export type Step = z.infer<typeof step>;

// A page a person looks at, drawn at one size. `id` names it across commits.
// `steps` act on the page after it loads; the frame is the state they leave.
const frame = z.strictObject({
  id: z.string().trim().min(1),
  path: z.string().startsWith("/"),
  steps: z.array(step).default([]),
  width: z.number().int().positive().default(1280),
  height: z.number().int().positive().default(800),
});

const schema = z.strictObject({
  dev: z.string().trim().min(1).default("dev"),
  build: z.string().trim().min(1).default("build"),
  output: z.string().trim().min(1).default("dist"),
  frames: z.array(frame).default([{ id: "home", path: "/", steps: [], width: 1280, height: 800 }]),
  install: z.string().trim().min(1).optional(),
  env: z.record(z.string().regex(NAME, "is not an env name"), needed).default({}),
});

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
