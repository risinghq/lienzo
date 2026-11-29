import path from "node:path";
import { refuse, type Refusal } from "./refusal.ts";

export const REACT_FRAMEWORKS = ["@storybook/nextjs", "@storybook/react-vite", "@storybook/react"];
const EXPORT = /^export\s+(default\s+)?(?:function|const|class)\s+([A-Z]\w*)/m;

export type NewStory = { ok: true; file: string; code: string };

// A CSF 3 file beside the component, with a `Default` story that sets no args.
// Only React components are written, the framework whose package the project
// declares.
export function storyFile(
  file: string,
  source: string,
  framework: string | undefined,
): NewStory | Refusal {
  if (!framework) return refuse("the project declares no React Storybook framework");

  const base = path.basename(file).replace(/\.[jt]sx$/, "");
  if (base === path.basename(file)) return refuse(`${file} is not a JSX file`);

  const found = EXPORT.exec(source);
  if (!found) return refuse(`${file} exports no component named in capitals`);

  const [, byDefault, name] = found;
  const imported = byDefault ? name : `{ ${name} }`;
  const code = [
    `import type { Meta, StoryObj } from "${framework}";`,
    `import ${imported} from "./${base}";`,
    "",
    `const meta = { component: ${name} } satisfies Meta<typeof ${name}>;`,
    "",
    "export default meta;",
    "",
    "export const Default: StoryObj<typeof meta> = {};",
    "",
  ].join("\n");

  return { ok: true, file: path.join(path.dirname(file), `${base}.stories.tsx`), code };
}
