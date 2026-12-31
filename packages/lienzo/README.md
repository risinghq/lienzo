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
and the canvas. Your repository needs no package, file or config for it. It
serves the script named `dev`, or the one the [settings](docs/configuration.md)
name, as it is written, with its flags and the commands around it. It runs under
Bun, or under Node for a Next project. A project with no such script gets the
dev server of Next, Nuxt or Vite, whichever it uses. On Next 14 lienzo leaves
out `--turbo`, whose pages it cannot edit, and the server runs on webpack.

The canvas shows your pages in frames, so while `dev` runs lienzo drops the
headers by which a site forbids that: `X-Frame-Options` and
`Content-Security-Policy`. Your builds keep them.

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
- Leave notes on elements, for an agent to read, do and answer. Start Claude
  Code or Codex from the canvas, or another agent with `--agent`.
- Undo and redo.
- The same edits as CLI commands and as MCP tools.

## More

- [Manual](docs/readme.md)
- [Architecture](docs/architecture.md)

lienzo is licensed under [Apache 2.0](LICENSE).
