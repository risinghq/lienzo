import { uncachedModule } from "./uncached.ts";

// Runs `nuxt dev` from the project's own Nuxt CLI, whose entry is the first
// argument, with lienzo's module added to the app's config. The CLI's
// `--extends` would replace the app's own layers, while an override's modules
// add to the app's modules.
type Cli = {
  runCommand(name: string, argv: string[], data: { overrides: object }): Promise<unknown>;
};

const [entry, ...argv] = process.argv.slice(2);
const cli = (await import(entry!)) as Cli;

await cli.runCommand("dev", argv, { overrides: { modules: [uncachedModule] } });
