# Development

```sh
mise run install
mise run check
```

Run both at the repository root. `check` builds the shell, typechecks both
programs, lints, checks formatting and runs the tests of every package. The
browser tests need Google Chrome installed.

The root runs oxlint and oxfmt over the whole repository: `bun run lint`,
`bun run format` and `bun run format:check`. The commands below run in
`packages/lienzo`.

| Command                                    | Does                                                         |
| ------------------------------------------ | ------------------------------------------------------------ |
| `bun run build`                            | Builds the shell into `dist/shell`. `dev` serves that build. |
| `bun run typecheck`                        | Typechecks `src`, `shell` and the React and Solid fixtures.  |
| `bun run test`                             | Runs the tests.                                              |
| `bun src/cli.ts dev --root fixture/react`  | Opens the canvas on the React fixture.                       |
| `bun src/cli.ts dev --root fixture/solid`  | Opens the canvas on the Solid fixture.                       |
| `bun src/cli.ts dev --root fixture/svelte` | Opens the canvas on the Svelte fixture.                      |
| `bun src/cli.ts dev --root fixture/vue`    | Opens the canvas on the Vue fixture.                         |
| `bun src/cli.ts dev --root fixture/nuxt`   | Opens the canvas on the Nuxt fixture.                        |
| `bun src/cli.ts dev --root fixture/next`   | Opens the canvas on the Next fixture.                        |
| `bun src/cli.ts dev --root fixture/astro`  | Opens the canvas on the Astro fixture.                       |

Rebuild the shell after a change under `shell/`.

## Draw the site's pictures

Run this after a change to how the canvas looks, and commit what it writes to
`apps/site/src/pictures/`:

```sh
bun run build
bun scripts/site-pictures.ts
```

It takes half a minute. Name `edit`, `tokens`, `versions` or `notes` to draw
only those. It fails when an edit no longer writes the class the site shows.

## Add a command

1. Write the source change as a function in `src/source/` that takes text and
   returns a `Patch`. Test it in `test/` with strings.
2. Export a `Command` from a file in `src/commands/`. Use `edit` or `editFile`
   from [file.ts](../src/commands/file.ts) to write, so undo records it.
3. Add it to the list in [registry.ts](../src/commands/registry.ts).
4. Add its row to [commands.md](commands.md).

## Style

- Leave a blank line between the steps of a function: read, decide, write,
  return.
- One function does one thing. Split a component when it has a second job.
- A comment states what the names cannot: an invariant, a browser behaviour, a
  reason. It does not narrate the code.
- Copy, code, comments and documents are English.

[architecture.md](architecture.md) says which folder owns what.
