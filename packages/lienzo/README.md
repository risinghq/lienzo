# lienzo

lienzo is a design canvas over a project's real pages, for a Vite project that
writes JSX with React or Solid, Svelte 5 components, SvelteKit included, or Vue
single-file components, Nuxt included, and for a Next or Astro project. It draws
the pages your dev server renders, at several device widths, side by side. When
you change an element on the canvas, lienzo patches the source file that made
it, and the dev server updates the page. There is no design file, so the design
cannot drift from the code.

It edits a class list or a text that the source states as a literal, a rule of a
stylesheet that styles the element, and a design token in a stylesheet. When the
code computes the value in any other way, lienzo refuses and says why. The
spacing, text and radius scales need Tailwind classes.

A person uses the canvas. An agent uses the same commands through the CLI or an
MCP server.

## Run it

```sh
cd your-project
bunx @risinghq/lienzo dev
```

lienzo needs [Bun](https://bun.sh). A Next project also needs Node, because Next
runs under it. To work on lienzo itself, see [Development](docs/development.md).

`dev` starts your project's own dev server and prints two addresses: the site
and the canvas. It does not change your Vite config. It serves the script named
`dev`, or the one [lienzo.json](docs/configuration.md) names. When the project's
`dev` script is Vite's own command, such as `vite` or `vite dev`, or there is no
`dev` script, lienzo starts Vite from the project's config, without the script's
flags. A Nuxt project whose script is `nuxt dev`, or that has no script, gets
the project's own Nuxt CLI, also without the script's flags. A Next project
whose script is `next dev`, or that has no script, gets the project's own Next
under Node, with the script's flags, so Turbopack and `--webpack` both work. Any
other `dev` script renders the pages itself, and lienzo runs it with Bun. An
Astro project's `astro dev` is such a script, and Astro's server gets lienzo
through it. lienzo cannot reach Next through such a script, so a Next script
that runs more than one command, such as a migration before `next dev`, fails
after 60 seconds. Run the other commands first and give the project a plain
`next dev`.

## Edit from a terminal

```sh
bunx @risinghq/lienzo class.set --at src/App.tsx:10:7 --class p-8
```

```json
{ "ok": true, "changed": ["src/App.tsx"] }
```

`p-8` takes the place of `p-2` in that element's class list. `md:p-3` stays,
because Tailwind does not let one override the other.

## What it does

- Frames: any page of the project at 390, 768, 1280 or 1536 px, on a canvas that
  pans and zooms.
- Select an element in a frame to see its tag, its source location and its
  classes.
- A tree of the page's elements, to select a parent or a child the pointer
  cannot reach.
- Change padding, gap, text size and radius from scales. Add or remove any class
  by name.
- Edit CSS properties by group: layout, size, spacing, text and background. With
  Tailwind, a value becomes the class the theme names, `16px` → `p-4`, and an
  edit in a wide frame holds from that frame's breakpoint up. With CSS modules,
  the edit goes in the rule, or in an `@media` block for that breakpoint.
- Edit the text of an element, also when a condition, a prop or a data file
  brings it.
- Edit the rules of the project's stylesheets that style an element, such as a
  CSS module's `.card` or a plain `main > #plain`: change a declaration's value
  or add a declaration.
- Change a design token, a variable in `@theme` or `:root`, and see every
  element that uses it change.
- Leave notes on elements, for an agent to read, do and answer. With
  `--agent claude` or `--agent codex`, each note starts the agent.
- Undo and redo.
- The same edits as CLI commands and as MCP tools.

## More

- [Manual](docs/readme.md)
- [Architecture](docs/architecture.md)

lienzo is licensed under [Apache 2.0](LICENSE).
