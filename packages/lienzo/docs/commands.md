# Commands

```sh
bun src/cli.ts <command> [--root DIR] [--class-attribute className|class] [--param value]...
```

```sh
bun src/cli.ts element.get --root fixture/react --at src/App.tsx:11:7
```

```json
{
  "ok": true,
  "changed": [],
  "data": {
    "tag": "button",
    "classes": "rounded bg-slate-900 p-2 text-white md:p-3",
    "text": null
  }
}
```

`bun src/cli.ts help` lists every command with its parameters. The verbs that
start servers are not commands: the [README](../README.md#run-it) covers `dev`,
[Sandbox](sandbox.md) covers `sandbox`, and [MCP](#mcp) covers `mcp`.

While `lienzo dev` serves the root, a command from the CLI or the MCP server
runs on that dev server, so the canvas can undo it. `dev` names its canvas in
`$XDG_RUNTIME_DIR/lienzo/`, or the system's temporary directory, for as long as
it runs. With no `dev` running, the command runs in its own process. `dev`
refuses to start for a root another `dev` already serves, since the two would
keep separate undo histories.

## Build

```sh
bun src/cli.ts build --root DIR
```

Builds the project as it ships, with each element's `data-lz` stamp kept in the
minified output. The output sits where the project's build puts it. The command
exits with the build's code.

## Snap

```sh
bun src/cli.ts snap --root DIR
```

```text
1 frames  ~/.local/state/lienzo/site-0c1d2e3f4a5b/captures/<commit>.json
```

Builds the project as `build` does, serves its `output`, and draws each of its
`frames` twice in Chrome. The clock, random numbers, animation, fonts and the
network are fixed. If a frame's two PNGs differ, the command exits 1 and names
the frame. Otherwise it writes the PNGs by hash to `blobs/` and a manifest of
frame to PNG hash and source files to `captures/`, in the project's
[state folder](configuration.md#where-the-settings-are). The manifest is named
for `HEAD`, or `working` when tracked files have changes.

## Review

```sh
bun src/cli.ts review --root DIR [--base REF]
```

```text
1 frame changed
- changed home@1280x800
```

Compares the capture of `HEAD` with the capture of its merge-base with `--base`
(`origin/HEAD` by default), and writes `review/index.html` in the project's
state folder: each changed frame before and after, with a mask of the pixels
that differ. Run `snap` at both commits first. The command exits 1 when either
capture is missing, or when the two were drawn by different Chrome versions,
since their PNGs are not comparable. Changed frames do not fail the command. A
frame whose size changed has no mask.

## Settings

```sh
bun src/cli.ts settings --root DIR
```

Prints the path of the file the project's [settings](configuration.md) are in,
and what it holds.

## Addresses

`--at` names an element in one of two ways:

- Its location, `file:line:column` of the `<` that opens it. Lines and columns
  count from 1. Commands answer with locations.
- Its id, `file#key`, which the `data-lz` attribute of each DOM element holds in
  the running site. An id names the same element after the file changes, so it
  is the one to keep between edits. `element.where` tells its location now.

The file is relative to the project root in both. See
[Architecture](architecture.md#elements-that-last) for how an element keeps its
id.

## The commands

| Command             | Parameters                             | Does                                                        |
| ------------------- | -------------------------------------- | ----------------------------------------------------------- |
| `element.get`       | `at`                                   | Reads the tag, the class list and the text.                 |
| `element.where`     | `at`                                   | Tells the element's location, or `null` when it is gone.    |
| `element.duplicate` | `at`, `with?`, `place?`, `to?`         | Copies the element right after itself, or to another place. |
| `element.move`      | `at`, `with?`, `place`, `to`           | Moves the element to another place in its file.             |
| `element.places`    | `at`, `with?`                          | Lists where `element.move` can put the element.             |
| `element.wrap`      | `at`, `with?`, `tag`, `style?`         | Wraps the element in a new tag.                             |
| `element.insert`    | `at`, `tag`, `place`, `from?`, `text?` | Adds an element or a component before, after or inside it.  |
| `element.openings`  | `file`                                 | Lists where `element.insert` can put a new element.         |
| `element.code`      | `at`, `with?`                          | Reads the code of an element, or of several of one file.    |
| `element.paste`     | `at`, `code`, `place`, `from?`         | Puts code before, after or inside the element.              |
| `element.remove`    | `at`, `with?`                          | Removes the element.                                        |
| `class.set`         | `at`, `class`                          | Adds a class, replacing the classes it overrides.           |
| `class.remove`      | `at`, `class`                          | Removes a class.                                            |
| `text.get`          | `at`, `shown?`                         | Lists the pieces of an element's text and where each is.    |
| `text.set`          | `at`, `text`, `from?`, `place?`        | Replaces an element's text, or the piece `from` names.      |
| `prop.set`          | `at`, `name`, `value?`                 | Sets an attribute to a plain string, or takes it out.       |
| `prop.list`         | `at`                                   | Lists the attributes the installed packages add to it.      |

| Command             | Parameters               | Does                                                      |
| ------------------- | ------------------------ | --------------------------------------------------------- |
| `variant.set`       | `at`, `variant`, `class` | Sets a class under a Tailwind variant, as `hover:bg-red`. |
| `page.list`         |                          | Lists the pages the file router serves, with their files. |
| `page.create`       | `route`                  | Creates the page file the router serves for a route.      |
| `story.create`      | `file`                   | Creates a `Default` story beside a React component.       |
| `component.extract` | `at`, `name`             | Moves an element into a new component and imports it.     |

| Command               | Parameters             | Does                                                               |
| --------------------- | ---------------------- | ------------------------------------------------------------------ |
| `component.list`      |                        | Lists the project's components `element.insert` can place.         |
| `component.installed` |                        | Lists the components of the packages the project depends on.       |
| `component.get`       | `at`                   | Reads the props a component's tag states and the ones it takes.    |
| `component.set`       | `at`, `name`, `value?` | Sets a prop of a component's tag, or takes it out without `value`. |

| Command        | Parameters                             | Does                                                             |
| -------------- | -------------------------------------- | ---------------------------------------------------------------- |
| `image.list`   |                                        | Lists the project's images, and the folder where a new one goes. |
| `image.get`    | `at`                                   | Reads the file an image shows and its alternative text.          |
| `image.insert` | `at`, `place`, `file`, `alt?`, `name?` | Adds an image that shows `file` before, after or inside it.      |
| `image.set`    | `at`, `file?`, `alt?`, `name?`         | Shows another file in an image, or changes its alternative text. |

## Text

`text.set` without `from` replaces the text of an element that holds only text.
With `from`, the text as the page shows it, it replaces one piece:

- text beside other elements, as `Hello` in `<p>Hello <b>you</b></p>`
- a string in an expression, as either arm of `{open ? "Close" : "Open"}`
- text that data or a prop brings, as `{item.title}`, `{t("home.title")}` or a
  component's `{children}`

For the last, lienzo reads the project's components, `.ts`, `.js` and `.json`
files, except tests and stories. It looks for the same words under a name the
element's expressions read: a property, a variable, an attribute, or the text
between a component's tags. When no name matches, an item of a list counts. When
several places hold the words, it refuses and names them. `place` picks one.

```sh
bun src/cli.ts text.set --root DIR --at src/Card.tsx:8:5 --from "Fast setup" --text "Quick setup"
```

`text.get` returns `pieces`, each with its `text`, its `places`, and `own`,
which is true when the element holds the text itself. Text from data or a prop
is listed when `shown`, a JSON list of what the page shows, names it.

Each place has:

- `at`: where the text is written, which `text.set` takes as `place`.
- `path`: the names around the text, outermost first, as `footer`, `links`,
  `label`. It is empty for text the element holds.
- `likely`: whether the element's file mentions the outermost name. These places
  come first.

## Component props

`component.get` and `component.set` work on a component's tag in a JSX file,
such as `<Button variant="ghost">`, and `at` is the tag's address. An element
such as `<button>` takes `prop.set`.

```sh
bun src/cli.ts component.set --root DIR --at src/Page.tsx:12:7 --name variant --value '"ghost"'
```

`component.get` returns the component's `name`, the `file` that declares it, and
its `props`. Each prop has:

- `kind`: `string`, `number`, `boolean`, or the list of values it takes. It is
  `null` for a computed prop whose type lienzo does not read.
- `state`: `stated`, `computed` or `absent`, by what the tag writes.
- `value`: what the tag states, or `null`.
- `fallback`: what the component uses without the prop, from a default in its
  parameters or from `defaultVariants`, or `null`.

lienzo follows the project's imports, path aliases and re-exports to the
component. It reads the props from their TypeScript types and from the variants
of a `cva` call used through `VariantProps`. A component from a package has
`file: null` and lists only the props its tag writes. A prop of another type,
such as a function or an object, shows only when the tag writes it.

`value` is JSON. `true` is written as the bare name and a new prop goes last, so
it overrides a spread before it.

## Creating

These commands add files or move code, on the same seam as the edits above. Undo
of a created file removes it, and redo writes it again.

- `variant.set` writes `class.set` with `variant:` before the class, so the
  Tailwind rule that one class replaces another of the same variant holds:
  `hover:bg-slate-700` then `hover:bg-slate-500` leaves the second. It refuses a
  project without `tailwindcss`.
- `page.create` takes a static route of lowercase words, and refuses one that
  has a file already. Next gets `app/<route>/page.tsx`, or `pages/<route>.tsx`
  in a project with only `pages/`, under `src/` when the project uses it. Astro
  gets `src/pages/<route>.astro`, Nuxt `pages/<route>.vue` (under `app/` when it
  exists) and SvelteKit `src/routes/<route>/+page.svelte`. A Vite project has no
  file router, so it refuses.
- `story.create` writes `Name.stories.tsx` beside a JSX file, with a CSF 3
  `meta` and a `Default` story with no args. It needs one of
  `@storybook/nextjs`, `@storybook/react-vite` or `@storybook/react` in the
  project or a manifest above it, and the file's first capitalised export is the
  component.
- `component.extract` works in JSX files. It moves the element to `Name.tsx` in
  the same folder and imports it after the file's last import. It refuses an
  element with a `{}` expression, since the expression may use a value of the
  file, a name the file already uses, and a file that exists.

## Several edits at once

`transaction` and `touches` take `--calls`, a JSON array of
`{ "name", "params" }`.

```sh
bun src/cli.ts transaction --root DIR --calls '[{"name":"text.set","params":{"at":"A.tsx:3:5","text":"1"}}]'
```

`transaction` runs the calls in order, each seeing what the one before wrote. If
one is refused, it names the call and writes nothing. Otherwise it writes every
file, and one undo takes the whole edit back. It is refused if a file changed on
disk while the calls ran. A transaction does not hold another, and neither list
holds `change.commit` or `change.propose`.

A call can move the elements after it to another line or column. Name them by
id, or order the calls of one file from its last location to its first.

An element a call makes has no id before the calls run. `$1` in `at` or `to`
names the element the first call answers with, `$2` the second. The transaction
then answers with the element named this way:

```json
[
  { "name": "element.duplicate", "params": { "at": "A.tsx:3:5" } },
  { "name": "text.set", "params": { "at": "$1", "text": "Copy" } }
]
```

`touches` runs the same calls and writes nothing. It returns each file the calls
would change, with the SHA-256 of its text before and after.

`class.set` asks Tailwind which classes conflict. `p-8` replaces `p-2` and
`px-4`, and keeps `md:p-3`. The names of the project's own theme count too. In a
project that does not declare `tailwindcss`, in its `package.json` or one above
it, `class.set` adds the class at the end and replaces nothing. When
`class.remove` takes the last class, it removes the attribute too.

A class edit reports the `rung` it ran on:

| `rung`    | Where the edit went                                                                                                                                                           |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `literal` | The class list the source states.                                                                                                                                             |
| `helper`  | A string argument of `cn(...)`, `clsx(...)`, `cx(...)`, `classNames(...)` or `twMerge(...)` in JSX. `class.set` and `class.remove` change the first argument the edit alters. |

`element.duplicate` and `element.remove` change the list of children the element
stands in. An element alone on its lines is removed with them, and its copy gets
lines of its own at the same indent. An element that shares a line is removed or
copied alone. The copy is the whole element as the source writes it, attributes,
children and comments inside it included. With `place` and `to` the copy goes
where a move would put the element.

`element.duplicate`, `element.move`, `element.places`, `element.wrap` and
`element.remove` take several elements of one file. `with` lists the ones beside
`at`, as a JSON array. They keep the order they have in the code. An element
inside another of the list goes with it. The command changes all of them or
refuses:

```sh
bun src/cli.ts element.move --root DIR --at A.tsx:3:5 --with '["A.tsx:4:5"]' --place inside --to A.tsx:9:5
```

`element.move` takes `place`. `earlier` and `later` step the element past its
previous or next sibling. `before` and `after` put it next to the element at
`to`, anywhere in the same file, and `inside` makes it the last child of that
element. An element alone on its lines moves with them and takes the indent of
the lines it moves to. An element that shares a line takes the blanks that part
it from its neighbour along.

A move may take an element into or out of a loop, a condition, a slot or a
callback. It refuses when the element uses a name that this code binds or tests:
`<b>{item.name}</b>` stays in the loop over `item`, and `<i>{user.name}</i>`
stays behind `{user && …}`. `element.places` lists the elements a move accepts
as `to`: `beside` for `before` and `after`, and `inside`. It leaves one refusal
out, of an element whose text a new indent would change.

`element.wrap` puts the element inside a new `tag`. Several join the first one,
and each has to be able to move there. `style` holds CSS properties of the new
element, as `{"display":"flex","gap":"16px"}`. A project with Tailwind gets
classes. Any other gets a rule, in the style block of the file or in the CSS
module it imports. An element alone on its lines gets the tags on lines of their
own at its indent, and moves one indent in. The indent unit is the smallest rise
between lines in the file. When the file has none, or a new indent would change
the element's text, the tags go on the element's own lines. `element.insert`
adds a `tag` that holds `text`, or nothing, at `place`: `before` or `after` the
element, or `inside` it after its last child. A void tag is written closed, as
`<hr />`. Both write only the HTML tags the page draws: not `script`, `style` or
`template`, or a custom element. Like a move, a wrap and an insert `before` or
`after` need the element in a list of siblings. `element.openings` lists the
elements of a file that take a new one `beside` them and `inside` them.

With `from`, `element.insert` places the component `tag` of that file. A JSX
file takes the components JSX files export. A `.vue`, `.svelte` or `.astro` file
takes other files of its kind, each named after its file:

```sh
bun src/cli.ts element.insert --root DIR --at src/Page.tsx:12:7 --place after --tag Button --from src/ui/button.tsx
```

It writes a value for each prop the component's types require: the first of a
fixed list, `0`, `false`, `"#"` for a link, the prop's name as text, an empty
function, an empty array, or `null` for a node. A component that takes text
starts with its own name. `component.list` gives each component's `name` and
`file`, and in `missing` the required props with no such value, such as
`book: Book`. A component with any is refused. The list leaves out stories,
tests, the files Next draws by their name, such as `page.tsx`, and the pages,
layouts, `App.vue` and `error.vue` of a Vue app. It also leaves out `App.svelte`
and SvelteKit's route files, such as `+page.svelte`.

`component.installed` lists the components of the packages in the project's
`package.json`, each with the `from` that `element.insert` takes, such as
`@acme/ui/button`:

```sh
bun src/cli.ts element.insert --root DIR --at src/Page.tsx:12:7 --place after --tag Button --from @acme/ui/button
```

It reads what a package exports: its types when it has them, else its source. A
component exported twice is listed once, from its own module rather than one
that gathers many. It leaves out what is written for a framework the project
does not depend on, and packages that name no framework. `absent` names the
packages a component imports that are not installed: install them before you
place it, since the page cannot draw it without them.

`prop.list` gives the attributes the installed packages add to any element, from
the file each names as `web-types` in its `package.json`: `does`, the values as
`kind`, and what the element states. `prop.set` writes one, and takes it out
without `value`.

The import is written once. A file that already imports the component keeps the
name it gave it. Otherwise the import comes from where most other files of the
project take it, as with a barrel file, then by an alias the project uses, then
by a relative path in the style of the file.

A `.vue` file takes the import in its `<script setup>`, which is added when the
file has no script. A component that Nuxt or `unplugin-vue-components` registers
goes by that name, with no import. lienzo reads the names from the
`components.d.ts` they write. A `.svelte` file takes the import in its instance
script, never in `<script module>`, and gets one when it has none.

`element.code` returns the `code` of an element at no indent, and `from`, its
file. `with` is a JSON array with the locations of more elements of the same
file. `element.paste` puts such code `before` or `after` the element at `at`, or
`inside` it, at the indent of its new place:

```sh
bun src/cli.ts element.paste --root DIR --at src/Page.tsx:12:7 --place after --code '<Badge tone="new" />' --from src/Card.tsx
```

`from` tells what the names in the code mean. A name `from` imports is imported
in the new file, with a relative path rewritten for it. A name `from` declares
and exports is imported from there. A name that both places have, such as the
`item` of a loop, takes the meaning it has where it lands. Any other name is
refused.

Each edit that adds, moves or removes an element returns the element to select
next as `data.at`: the location of the copy, the wrapper, the moved or the new
element, or `null` after a removal. Its undo and redo tell the canvas which
element to select, by its id.

```json
{ "ok": true, "changed": ["src/App.tsx"], "data": { "at": "src/App.tsx:19:7" } }
```

## Images

`image.insert` writes an `<img>` with the size of the file as `width` and
`height`, and `alt`, empty when it is not given:

```sh
bun src/cli.ts image.insert --root DIR --at src/Page.tsx:12:7 --place after --file src/assets/hero.webp --alt "The shop at night"
```

An image in `public`, or `static` in SvelteKit, is named by its address on the
site. Any other is imported, and in Next and Astro its `.src` is read. A `.vue`
file takes the relative path, which its compiler imports. A project without
Tailwind also gets a rule that keeps the image inside its container.

`image.set` keeps the `width` of the `<img>` and fits its `height` to the new
file. It takes out `srcset` and `sizes`, and the import of the old file when
nothing else names it. `image.get` returns `file`, or `null` when the address is
not a file of the project, `alt`, and as `fixed` the reason `image.set` cannot
change the file.

`name` is for the canvas: it sent the image to the server before, and the
command copies it to `file`. `/__lienzo/api/asset/<path>` returns an image of
the project, with its path from the root encoded.

### Image components

`image.get` and `image.set` also take the default export of `next/image` and
`next/legacy/image`, and `Image` and `Picture` of `astro:assets`. `image.insert`
writes `Image` where a file of the project already imports that module, and an
`<img>` otherwise, since Next refuses to draw the component under some settings.
An image whose file states no size always gets an `<img>`.

The component takes an import whole, as `src={hero}`, and reads the size from
it. An address tells it no size, so the tag then gets `width` and `height`,
unless it states `fill`, `inferSize` or spreads its props. `sizes` stays. In
Next, `blurDataURL` goes with the old file, and so does `placeholder="blur"`
when Next makes no preview of the new one.

### A site under a base

On the dev server, an image in `public` follows the `base` of Astro or Vite. An
Astro file states the whole address, as `/docs/cup.png`. A `.vue` file states
`/cup.png`, to which its compiler adds the base. Any other file imports
`/cup.png`, and Vite adds the base to what the import gives.

A command from a terminal does not know the base and writes `/cup.png`. The
`basePath` of Next is not followed.

## Tokens

A token is a custom property that a stylesheet declares in `@theme` or on
`:root`. The token commands read every `.css` file of the project, outside
`node_modules`, build folders and folders whose name starts with a dot.

A theme gives a token another value. `token.list` returns that value with its
`theme`, written as in the stylesheet:

- a class or attribute on `:root` or `html`, as `:root[data-theme="dark"]`
- a class or attribute that names a theme by itself, as `.dark`
- the system's scheme, as `@media (prefers-color-scheme: dark)`
- a Tailwind variant, as `@variant dark`

`token.set` with a `theme` that gives the token no value adds one, after the
last token that the stylesheet gives the theme.

A declaration inside any other `@media`, `@supports` or `@container` is an
override for some screens. It is not listed.

| Command      | Parameters                           | Does                                            |
| ------------ | ------------------------------------ | ----------------------------------------------- |
| `token.list` | none                                 | Lists each token with its value and its file.   |
| `token.set`  | `name`, `value`, `[file]`, `[theme]` | Replaces the value where the token is declared. |

```sh
bun src/cli.ts token.set --root ../your-project --name --color-brand --value '#ff0000'
bun src/cli.ts token.set --root ../your-project --name --color-brand --value '#ff0000' --theme .dark
```

```json
{ "ok": true, "changed": ["src/style.css"] }
```

Pass `file` when more than one stylesheet declares the token.

## The design system

| Command       | Parameters | Does                                                                      |
| ------------- | ---------- | ------------------------------------------------------------------------- |
| `design.list` | none       | Lists the tokens and the components, each with how many places use it.    |
| `design.uses` | `key`      | Lists the places that use one: the file, the line, and the element there. |

The components are the project's own and those its files draw from a package.
`key` is a token's name, or a component's `key` from `design.list`, since two
components can share a name.

A place uses a token when it names the variable or carries a Tailwind class that
reads it. An element counts once, however many of its classes read the token.
Tests and type declarations are not read. A class that the code builds from
pieces, as `` `text-${tone}` ``, is not found, so a token listed with no uses
can still have one.

A use in an element has its address in `at`, for the commands that take one. A
use outside an element has `within` only: the selector of the CSS rule, or the
class or variable written there.

## The open canvas

These commands read what only the canvas knows, so an agent can act on what the
person points at. They need `lienzo dev` serving the root and one canvas open on
it. The dev server asks the canvas and waits up to 5 seconds for its answer.

| Command            | Parameters | Does                                                                                                        |
| ------------------ | ---------- | ----------------------------------------------------------------------------------------------------------- |
| `selection.get`    | none       | Reads the selection: its `frame`, its element's `at`, the `index` of its node and the `count` of nodes.     |
| `frame.list`       | none       | Lists the frames, each with its `id`, page `path`, page `url`, `width` and `height` in px, and its `theme`. |
| `frame.screenshot` | `frame`    | Draws the frame's page at the frame's size and theme and writes a PNG. `data.file` is its path.             |
| `frame.states`     | `frame`    | Opens the frame's page in every state beside it. `data` lists each `state` and its `frame`.                 |
| `frame.review`     | `frame`    | Lists what the page gets almost right, each with its `at`, a `rule`, a `text` and the `fix` when one does.  |
| `variation.open`   | `name`     | Opens each version of an element in its own frame. `data` lists each `version` and its `frame`.             |

```sh
bun src/cli.ts selection.get --root ../your-project
```

```json
{
  "ok": true,
  "changed": [],
  "data": { "frame": "a", "at": "src/App.tsx:11:7", "index": 0, "count": 1 }
}
```

An element in a list draws one node per item: `count` is how many it draws in
the frame and `index` is which one is selected. An edit at `at` changes them
all.

`frame.screenshot` loads the page in a headless Google Chrome, which must be
installed, and writes the PNG to `lienzo/screenshots/` in the system's temporary
directory. It takes the page's opening animations to their end, and draws the
page at the top, not as the canvas has scrolled it. A frame that shows a
version, which `frame.list` names in `shows`, is drawn around that version.

`frame.review` measures the page as the canvas shows it
([what it looks for](canvas.md#problems)). A `fix` is a `property` and a `value`
for `style.set`, and `count` is how many nodes of the element have the fault.

`frame.states` opens the page with its data loading, empty and failed, after
each saved [flow](#flows), in the other theme and at the other screen sizes,
with up to six sibling stories when the page is a story. A second call opens
only what is missing. `frame.list` gives a frame whose data is held a `data`,
with the state in `as` and the requests it applies to in `of`. It gives one that
plays a flow a `flow`, with its `id`, `path` and `steps`. `frame.screenshot`
refuses to draw a flow that stops before its end, and names the step.
[Every state of a page](canvas.md#every-state-of-a-page) says how a state is
made and which pages have none.

`variation.open` reads the versions from the page, so write them in the source
first, as siblings after the element:

```tsx
<h1 data-lienzo-variation="title" data-lienzo-version="original">Ship faster</h1>
<h1 data-lienzo-variation="title" data-lienzo-version="short" hidden>Ship</h1>
```

Names are lowercase letters, digits and dashes. Every version but the original
is `hidden`, so the site shows the original outside the canvas. Versions of
something new have no `original`: the first one is not `hidden`, and takes its
place. The canvas waits up to 4 seconds for the page to draw them. Call it again
after you add or remove a version: it opens the new ones and closes the frames
of the ones that went.

`variation.keep` makes one version the only one. It takes `at`, the location of
any of the versions, and `version`, the one that stays:

```sh
bun src/cli.ts variation.keep --root ../your-project --at src/App.tsx:11:7 --version short
```

It removes the other versions from the file, and `data-lienzo-variation`,
`data-lienzo-version` and `hidden` from the one that stays. The original keeps a
`hidden` of its own. It needs no canvas, and one undo takes it back. As with
`element.remove`, an import that only a removed version used stays.

## Flows

`frame.add` writes a frame to the project's
[settings](configuration.md#where-the-settings-are). The canvas's "Flow" tab
calls it with the steps it recorded. `frame.remove --id ID` takes a frame away.
`flow.list` lists the frames that have steps, each with its `id`, `path`,
`width`, `height` and `steps`.

| Parameter | Required | Meaning                                                      |
| --------- | -------- | ------------------------------------------------------------ |
| `id`      | yes      | The frame's name. A name the project already has is refused. |
| `path`    | yes      | The page path, starting with `/`.                            |
| `steps`   | yes      | The [steps](configuration.md) as a JSON array in a string.   |
| `width`   | no       | In px, 1280 by default.                                      |
| `height`  | no       | In px, 800 by default.                                       |

Settings that list no frames get the default `home` frame written out first.
When the canvas's dev server serves the page and `steps` is not empty, the
command plays the frame twice in fresh pages. It saves the frame only when every
step finds its target and both runs draw the same PNG. A refusal names the step
and its stamp, as in
`step 2 of frame "cart": src/Cart.tsx:12:5 matches 0 elements`.

Both commands are undoable edits when the repository commits a `lienzo.json`.
Outside the repository they are not part of its undo history, and a transaction
refuses them.

## Notes

A note asks for a change to one or more elements. A person leaves it on the
canvas, and an agent does it.

| Command           | Parameters           | Does                                                                                                                                 |
| ----------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `note.add`        | `elements`, `text`   | Leaves a note. `elements` is a JSON array of `{ "at", "index" }`. Also takes `page`, `width`, `height`, `place`, `versions`, `area`. |
| `note.list`       | none                 | Lists the notes not resolved, oldest first. `--resolved true` lists the resolved ones too.                                           |
| `note.take`       | `id`                 | Marks an open note as taken and reads the tag, classes, text and style of each element, as `details`.                                |
| `note.screenshot` | `id`                 | Draws the note's page, scrolled to its elements with an outline around them. `data.files` holds the PNG.                             |
| `note.copy`       | `id`, `name`, `file` | Copies an image or a file of the thread into the project as a new `file`, byte for byte.                                             |
| `note.reply`      | `id`, `text`         | Adds a message. A person's reply opens the note again. An agent's leaves its state as it is.                                         |
| `note.resolve`    | `id`                 | Marks a note as done. `text` adds a last message.                                                                                    |
| `note.stop`       | `id`                 | Stops the agent lienzo started on a note, until a person replies.                                                                    |
| `note.undo`       | `id`                 | Takes back what changed in the source between `note.take` and `note.resolve`.                                                        |
| `note.redo`       | `id`                 | Puts back what `note.undo` took back.                                                                                                |

```json
{
  "id": 1,
  "state": "open",
  "elements": [{ "at": "src/App.tsx:18:7", "index": 0 }],
  "page": { "path": "/", "width": 390, "height": 844 },
  "agent": null,
  "thread": [
    { "by": "human", "text": "Say who it is for", "time": 1797967223074 }
  ],
  "changed": null,
  "pictures": null
}
```

`at` is where the element is now: a note follows its element through edits made
in lienzo or outside it. When an edit removes the tag, or rewrites it past
recognition, the element has `"lost": true` and `at` is its id. Undoing that
edit finds it again.

`agent` names the agent that has a taken note, as its MCP client calls itself,
and is `null` for any other note. A message with `"guest": true` came through a
share, and `from` is its writer's GitHub login when they signed in.

`note.add` also takes `versions`, from 1 to 3, to ask for versions of the
element to choose from, and `place`, which is `before`, `after` or `inside`, to
ask for something new there. Each needs a note on one element, and the note
shows them. `note.take` then returns `data.how`, which says how to write them.

`note.take` also returns `data.nearby`, what an agent looks up before it changes
the elements:

| Field    | Holds                                                                                                                                                                                   |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `source` | The lines around each element, as `{ "file", "line", "text" }`.                                                                                                                         |
| `rules`  | Up to 240 lines of the CSS rules of the classes in those lines and of the elements around them, those of the closest elements first, with their `condition` when an at-rule holds them. |
| `uses`   | Up to 10 other lines that use the elements' own classes, as `file:line: text`.                                                                                                          |
| `tokens` | Up to 80 design tokens with their values: those the rules read, then those the stylesheets read most. `token.list` returns them all.                                                    |

For a note on a part of the page, `note.add` takes `area`, a JSON
`{ "x", "y", "width", "height" }` in px from the top left corner of the first
element, which holds it. The other elements are what the area covers. It needs
`page`, and goes with neither `versions` nor `place`. `data.how` then says where
the area is, and `note.screenshot` outlines it instead of the elements. For any
other note, `data.how` is `null`.

`pictures` is `{ "before", "after" }` once an agent that lienzo started has
resolved the note, each a file under `/__lienzo/api/picture/`.

A message with images or files has `images` and `files`, their names. `note.add`
and `note.reply` take both, each a JSON array, with up to 6 names in all. To get
a name, post the image or the file:

```sh
curl --data-binary @wanted.png http://localhost:5173/__lienzo/api/image
curl --data-binary @menu.csv "http://localhost:5173/__lienzo/api/file?name=menu.csv"
```

```json
{ "ok": true, "changed": [], "data": { "name": "image-<hash>.png" } }
```

An image is a PNG, JPEG, GIF or WebP of up to 5 MB, and
`/__lienzo/api/picture/<name>` returns it. A file is a PDF or a text, such as a
CSV, of up to 10 MB, and `/__lienzo/api/file/<name>` returns it. Text comes back
in UTF-8. An image or file that no note names is deleted after a day or later,
when another one is added.

Over MCP, the answer to `note.take` carries the newest 8 images of the thread.
It also saves the newest 8 files on the agent's machine and says where each is.
It holds a text of up to 8,000 characters whole, and the start of a longer one.

`note.copy` puts one of them in the project, so that a page can show it or link
to it. `name` is the name in the thread, and `file` keeps its extension:

```sh
bun src/cli.ts note.copy --root ../your-project --id 1 --name file-<hash>-menu.pdf --file public/menu.pdf
```

`changed` is `{ "files", "undone" }` once a resolved note has changed files
under the root. `note.undo` and `note.redo` return `data.left`, the files that
changed since and stay as they are. When an agent you run takes several notes at
once, the work on each one starts where the last one was resolved. Without a git
repository, `changed` stays `null`. Files that git ignores are not counted.

`note.screenshot` needs `lienzo dev` serving the root, and a note with a `page`.
The other note commands need neither. It works with no canvas open. With
`versions`, names separated by commas, it draws the page around each of those
versions of the note's variation, `note-<id>`, with no outline. `data.files` has
one PNG for each, in that order.

When an agent resolves a note with `versions`, the open canvas opens them as
`variation.open` does.

Notes stay out of the project. They are in `lienzo/<folder>-<hash>/notes.json`
under `$XDG_STATE_HOME`, or `~/.local/state`, on the machine that holds the
source. The `turns.git` beside it holds what undo needs. Deleting it loses only
that.

## Changes

The change commands review, commit and propose what lienzo wrote, in this run of
`lienzo dev` or an earlier one. They need `lienzo dev` serving the root, in a
git repository with at least one commit. The root can be a folder of a larger
repository, as in a monorepo.

| Command          | Parameters | Does                                                                                                          |
| ---------------- | ---------- | ------------------------------------------------------------------------------------------------------------- |
| `change.list`    | none       | Lists each file lienzo and its agents changed since the last commit: its `file`, its `diff` and `foreign`.    |
| `change.commit`  | `message`  | Commits the files `change.list` lists, and no other file, even one already staged. `data.commit` is its hash. |
| `change.propose` | `message`  | Commits like `change.commit`, pushes the branch to `origin` and opens its pull request with gh.               |

```sh
bun src/cli.ts change.commit --root ../your-project --message 'site: pad the save button'
```

```json
{
  "ok": true,
  "changed": [],
  "data": { "commit": "3f2a9c1", "files": ["src/App.tsx"] }
}
```

A file lienzo wrote and then undid back to the last commit is not listed.

## Problems

| Command        | Parameters | What it does                                                                                      |
| -------------- | ---------- | ------------------------------------------------------------------------------------------------- |
| `problem.list` |            | Lists what went wrong in the dev server, the open pages and the canvas, with where and how often. |

## History

The history commands list the steps that changed files and return to one of
them. They need `lienzo dev` serving the root. The steps outlast it, in
`history.db` in the [state folder](configuration.md#where-the-settings-are). It
keeps the last 5,000 steps, the last 200 pictures and those of the named steps.

| Command           | Parameters     | Does                                                                                                          |
| ----------------- | -------------- | ------------------------------------------------------------------------------------------------------------- |
| `history.list`    | `[limit]`      | Lists the steps, newest first, 200 unless `limit` says otherwise.                                             |
| `history.show`    | `step`         | Gives one step and its `changes`: each `file` and its `diff`, `null` for a file that is not text.             |
| `history.compare` | `step`         | Gives the `changes` between the step, or the start with `0`, and now, for each file that later steps changed. |
| `history.name`    | `step`, `name` | Names the point after the step, in up to 80 characters. An empty `name` takes it out.                         |
| `history.return`  | `step`         | Puts the files that later steps changed back as they were after the step, or before the first one with `0`.   |

A step has an `id`, its `time`, `by` (`human` or `agent`), the `agent`'s name
when it gave one, a `title`, its `files`, `undone`, and the `name` a person gave
it. `picture` is the view of the page it was drawn in, when there is one. A
return is a step too, so undo takes it back. `foreign` is `null` when the file
holds only lienzo's edits, and otherwise says why it does not: the file held
uncommitted changes before lienzo's first edit, or it changed outside lienzo
since lienzo last wrote it. A file lienzo created is listed and committed like
the others. So is what changed in the source between `note.take` and
`note.resolve`, whichever tool the agent used. `change.commit` refuses while any
listed file has a `foreign` reason, so a commit never carries work lienzo did
not make. Commit those files by hand. The list lasts as long as the dev server.

`change.propose` opens a pull request as the person logged in to gh. On the
repository's default branch, or with no branch checked out, it first starts a
branch named from the message's first line, such as
`lienzo/pad-the-save-button`, with `-2` added when that name is taken. On
another branch it commits there. With nothing new to commit on such a branch, it
pushes the branch as it is. The message's first line is the pull request's
title. The body is the rest of the message, a line that says the canvas proposed
it, and the files committed. A branch whose pull request is already open gets
the new commit, and `opened` is `false`. lienzo asks GitHub for the default
branch before it commits, so a missing or logged-out gh stops it with nothing
done.

```sh
bun src/cli.ts change.propose --root ../your-project --message 'site: pad the save button'
```

```json
{
  "ok": true,
  "changed": [],
  "data": {
    "branch": "lienzo/site-pad-the-save-button",
    "commit": "3f2a9c1",
    "files": ["src/App.tsx"],
    "pull": "https://github.com/owner/site/pull/12",
    "opened": true
  }
}
```

`commit` is `null` when lienzo had nothing new to commit.

## Stories

`story.list` reads the stories of a project whose `dev` script runs
`storybook dev`. It needs `lienzo dev` serving the root, and reads the
`index.json` that Storybook serves on the same dev server.

| Command      | Parameters | Does                                                                                        |
| ------------ | ---------- | ------------------------------------------------------------------------------------------- |
| `story.list` | none       | Lists each story: its `id`, `title`, `name`, the stories `file` and the `export` naming it. |

```json
{
  "ok": true,
  "changed": [],
  "data": [
    {
      "id": "button--primary",
      "title": "Button",
      "name": "Primary",
      "file": "src/Button.stories.tsx",
      "export": "Primary"
    }
  ]
}
```

A story's page is `/iframe.html?id=ID&viewMode=story`. That page draws the story
alone, through the project's `.storybook/preview`, so a frame on it shows the
component as its stories render it. lienzo reads index version 5, which
Storybook 7 to 10 write, and refuses any other version.

The args commands read and write the `args` object a story declares in its own
export, in a CSF 3 `export const Name = {...}` or a CSF 4
`export const Name = meta.story({...})`. They take the `file` and `export` that
`story.list` gives, and need no dev server.

| Command    | Parameters                       | Does                                                                                           |
| ---------- | -------------------------------- | ---------------------------------------------------------------------------------------------- |
| `args.get` | `file`, `export`                 | Lists each arg the story's `args` object states, in source order, with its `name` and `value`. |
| `args.set` | `file`, `export`, `arg`, `value` | Sets the arg to `value`, a JSON string, number or boolean, as a literal.                       |

```sh
bun src/cli.ts args.set --root ../your-project --file src/Button.stories.tsx --export Primary --arg label --value '"Guardar"'
```

An arg's `value` in `args.get` is `null` when the source computes it, and
`args.set` refuses to set that arg. `args.set` replaces a literal in place and
keeps a string's quote style. An arg the object lacks goes last, after any
spread, so the new value is the one the story renders. Args from `meta`, from a
spread or from Storybook's controls are not the story's own, so lienzo neither
lists nor edits them.

## Rules

The rule commands edit one rule of a `.css` file in the project, outside
`node_modules`, or of the `<style>` blocks of a `.svelte` or `.vue` component.
The rule is the one whose selector list is the one given, under exactly the
at-rules `condition` names. Whitespace in the selector does not count. A
component's blocks count as one stylesheet, so a selector written in two of them
is refused. A block with a `lang` other than `css`, such as `scss`, is refused
for the whole file.

`condition` names the `@media`, `@supports`, `@container` and `@layer` rules
around the rule, outermost first, each with its prelude, joined by a space:
`@media (width < 40rem)`, or `@layer base @media (width < 40rem)`. Without
`condition`, the rule is one outside any of them. Spacing inside a prelude and
around `:`, `,` and parentheses does not count. A rule inside another rule, or
under any other at-rule such as `@scope` or `@keyframes`, is never edited: its
selector alone does not say what it matches.

A rule is named in one of two ways:

- `file`, `selector` and `condition`, as `src/plain.css` and `main > #plain`.
- `at`, an element whose class attribute is exactly `{styles.card}` or
  `{styles["card"]}`, where `styles` is the default import of a `.module.css`
  file named by a relative path. The selector is `.card`, outside any at-rule.

| Command     | Parameters                                  | Does                                                                    |
| ----------- | ------------------------------------------- | ----------------------------------------------------------------------- |
| `rule.get`  | `at`, or `file`, `selector` and `condition` | Reads the stylesheet, the selector, the condition and each declaration. |
| `rule.set`  | the same, `property`, `value`, `breakpoint` | Replaces the property's value, or adds the property last.               |
| `rule.find` | `css`, `offsets`, `from`                    | Names the source of rules the browser holds from one stylesheet.        |

`rule.find` takes a stylesheet as the dev server serves it, and `offsets`, a
JSON array with the offset in that text at which each rule's selector starts,
counted from 0 in UTF-16 units. For each rule it reads the stylesheet's inline
source map, finds the rule that starts where the map points, and reads it as
`rule.get` does. The canvas turns on Vite's `css.devSourcemap` for this. Its
`data` is a list with an answer for each rule, in order: what `rule.get`
returns, or a refusal, which leaves the others standing. An answer names the
selector as the source states it, so a CSS module class comes back as `.card`,
not `._card_eoez1_1`, and a Svelte component's `h1.svelte-1n46o8q` as `h1`.

`from` is the absolute path of the file the stylesheet was served from. A map
may name its source relative to that file, as Svelte's does, and `rule.find`
refuses such a map without `from` rather than guess. The canvas reads `from`
from the `data-vite-dev-id` that Vite sets on each `<style>` it injects.

```sh
bun src/cli.ts rule.get --root fixture/react --at src/App.tsx:22:7
```

```json
{
  "ok": true,
  "changed": [],
  "data": {
    "file": "src/card.module.css",
    "line": 1,
    "selector": ".card",
    "condition": "",
    "declarations": [
      { "property": "padding", "value": "4px" },
      { "property": "color", "value": "#0f172a" }
    ],
    "breakpoints": [
      { "name": "", "width": 640 },
      { "name": "", "width": 768 },
      { "name": "", "width": 1024 },
      { "name": "", "width": 1280 }
    ]
  }
}
```

`file` is relative to the project root, `line` is where the rule starts in it,
and the declarations keep their source order. `breakpoints` are the widths of
the `min-width` queries in the project's stylesheets, or 640, 768, 1024 and 1280
when they have none.

`rule.set` adds a property the rule does not declare after the rule's last
declaration, in that declaration's indentation. An empty `value` removes the
declaration, and the rule stays when it was the last one. `breakpoint` is a
width in px, such as `768`, for a rule outside any at-rule: the property then
holds from that width up, under an `@media` query. When the stylesheet has no
such rule, `rule.set` adds a block after the rule and after its blocks from
smaller widths, so the larger width wins:

```css
.card {
  padding: 4px;
}

@media (min-width: 768px) {
  .card {
    padding: 8px;
  }
}
```

The new block repeats the query of another stylesheet in the project that holds
from the same width, such as `screen and (min-width: 48em)`.

## Style

The style commands work in CSS properties, whatever writes them. On an element
with a literal class list, in a project that declares `tailwindcss`, they read
and write Tailwind classes. On an element whose class is one CSS module class,
they read and write its rule, as `rule.get` and `rule.set` do.

On any other element with a literal class list, or none, they read and write the
rule that selects it most specifically, among its component's own `<style>`
blocks and the project's `.css` files. The source has to show that the rule
selects it: by tag, class and id, on the element and on those around it in its
file. A rule with a state, an attribute or a sibling in its selector, or inside
`@media`, is passed over. The page knows more than the source does, so the
canvas uses the rules the page applies.

| Command     | Parameters                                             | Does                                                    |
| ----------- | ------------------------------------------------------ | ------------------------------------------------------- |
| `style.get` | `at`                                                   | Reads each property the classes or the rule set.        |
| `style.set` | `at`, `property`, `value`, `[variant]`, `[breakpoint]` | Sets one property, or removes it when `value` is empty. |

```sh
bun src/cli.ts style.set --root fixture/react --at src/App.tsx:11:7 \
  --property padding-top --value 20px --variant xl
```

```json
{ "ok": true, "changed": ["src/App.tsx"], "data": { "class": "xl:pt-5" } }
```

Tailwind is the project's: lienzo loads the stylesheet that imports
`tailwindcss` nearest the element, with its `@theme` and plugins. `style.set`
writes the class that theme names for the value. `padding: 16px` is `p-4`, and
`color: #0f172a` is `text-brand` when the theme holds that colour. A value no
utility names stays an arbitrary property, such as `[scroll-snap-type:x]`. A
value two theme names share stays arbitrary too. The new class replaces the
classes it overrides under the same variant, as in `class.set`.

`variant` is any Tailwind variant, such as `md` or `md:hover`, and the property
then holds only under it. An empty `value` removes the classes that set the
property under that variant, and leaves the others.

`breakpoint` is a width in px, such as `768`, and the property then holds from
that width up. With Tailwind it is the variant the theme names for the width, or
`min-[900px]` when it names none. A `variant` goes after it, as in `md:hover`.

For a CSS rule, it is the `breakpoint` of [`rule.set`](#rules). `style.set` then
answers with the `file` and `selector` of the rule it wrote, since other
elements can share it.

For Tailwind, `style.get` answers with each declaration, the class that sets it
and its variant, and the theme's breakpoints with their width in px, narrowest
first. It leaves out Tailwind's own `--tw-*` variables and what a utility sets
on some screens only, such as the `max-width` that `container` sets per
breakpoint. A theme value is resolved, so `p-8` reads as `calc(0.25rem * 8)`.

```json
{
  "source": "tailwind",
  "declarations": [
    {
      "property": "padding",
      "value": "calc(0.25rem * 3)",
      "variant": "md",
      "class": "md:p-3"
    }
  ],
  "breakpoints": [
    { "name": "sm", "width": 640 },
    { "name": "md", "width": 768 }
  ]
}
```

For a CSS rule, `data` is the rule's `file`, `line`, `selector` and
`declarations`, each with `variant: ""`, and the `breakpoints` of `rule.get`.
`by` is `module` when the class names it, and `selector` when its selector does.

The first edit after the server starts, or after the stylesheet that imports
Tailwind or one it imports changes, takes about three seconds while Tailwind
indexes its utilities. The next ones take milliseconds.

## Results

A command prints one JSON object and exits 0, or 1 when it refuses. A bad
argument exits 2.

```json
{ "ok": true, "changed": ["src/App.tsx"] }
{ "ok": false, "reason": "className of <h1> is computed, not a literal" }
```

A command refuses instead of guessing. The reasons:

| Case                                                                                                                                     | Command                                                                                                 |
| ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| No language reads the file's extension, such as `.mdx`.                                                                                  | all that take `at`                                                                                      |
| No element starts at the location, or the element of the id is gone. The file changed.                                                   | all that take `at`                                                                                      |
| The class attribute is an expression, and no string argument of a class helper carries the class.                                        | `class.set`, `class.remove`                                                                             |
| The element has no class attribute and spreads props that may carry one.                                                                 | `class.set`, `class.remove`                                                                             |
| The new class list holds `"`, `` ` ``, `{`, `}` or `\`.                                                                                  | `class.set`, `class.remove`                                                                             |
| The element holds elements or expressions, not only text.                                                                                | `text.set`                                                                                              |
| `from` is no text the source states for the element, several places state it and no `place` is given, or `place` is not one of them.     | `text.set`                                                                                              |
| The element is void, such as `<img>`, and has no content.                                                                                | `text.set`                                                                                              |
| The new text holds `{`, `}`, `<` or `>`.                                                                                                 | `text.set`                                                                                              |
| The code holds the element as one value, as in `{ok && <b />}` or `return <main />`, where a sibling breaks it.                          | `element.duplicate`, `element.move`, `element.remove`, `element.wrap`, `element.insert`                 |
| The element, or the sibling a move passes, has `v-if`, `v-else-if` or `v-else`, whose order the template fixes.                          | `element.duplicate`, `element.move`, `element.remove`, `element.wrap`, `element.insert`                 |
| The element is already the first or last of its siblings.                                                                                | `element.move`                                                                                          |
| `to` is in another file, or is the element itself or something in it.                                                                    | `element.move`, `element.duplicate`                                                                     |
| The element uses a name that a loop, condition, slot or callback around its old or new place binds or tests.                             | `element.move`                                                                                          |
| The move goes into or out of an `<svg>` or a `<math>`.                                                                                   | `element.move`                                                                                          |
| The move changes the element's indent, and it holds a `<pre>`, a `<textarea>`, a template literal, or a line indented less than its tag. | `element.move`                                                                                          |
| `tag` is not an HTML tag the page draws, such as `Card`, `my-el` or `script`.                                                            | `element.wrap`, `element.insert`                                                                        |
| The new tag would stand in an `<svg>` or a `<math>`, whose children are not HTML.                                                        | `element.wrap`, `element.insert`                                                                        |
| `text` holds `<`, `>`, `{`, `}` or `&`, or `tag` is void.                                                                                | `element.insert`                                                                                        |
| The component of `from` is for another framework's files, needs a prop only code can give, or has a name taken in the file.              | `element.insert`                                                                                        |
| `from` is given and the `.vue` file of `at` has a `<script>` but no `<script setup>`, so an import alone names no component.             | `element.insert`                                                                                        |
| The component draws the file it would go in, itself or through others, so it would draw itself without end.                              | `element.insert`                                                                                        |
| `tag` is void, such as `hr`, so it has no content to wrap the element.                                                                   | `element.wrap`                                                                                          |
| `place` is `inside`, and the element it goes in is a component or has no closing tag.                                                    | `element.move`, `element.insert`                                                                        |
| `place` is not `before`, `after` or `inside`.                                                                                            | `element.insert`, `element.paste`                                                                       |
| The element is no image, stands in a `<picture>`, spreads its props, or code works out its `src` or `alt`.                               | `image.set`                                                                                             |
| `file` is not an image of the project.                                                                                                   | `image.insert`, `image.set`                                                                             |
| `name` is given and `file` exists, is outside the project or has another extension, or the call is one of several.                       | `image.insert`, `image.set`                                                                             |
| `name` is an SVG and the command came through a share.                                                                                   | `image.insert`, `image.set`                                                                             |
| `with` names an element of another file.                                                                                                 | `element.code`, `element.duplicate`, `element.move`, `element.places`, `element.remove`, `element.wrap` |
| `style` is given, and the file has no Tailwind, style block or CSS module.                                                               | `element.wrap`                                                                                          |
| `code` is not one or more whole elements, or starts with a `v-else` whose `v-if` is not in it.                                           | `element.paste`                                                                                         |
| The code uses a name that `from` sets and does not export, or that means something else in the file of `at`.                             | `element.paste`                                                                                         |
| `from` is a file of another framework than the file of `at`.                                                                             | `element.paste`                                                                                         |
| The class is not exactly `{name.member}` or `{name["member"]}`.                                                                          | `rule.get`, `rule.set`                                                                                  |
| `member` needs an escape to be a selector, as in `{styles["a.b"]}`.                                                                      | `rule.get`, `rule.set`                                                                                  |
| `name` is not the default import of a relative `.module.css` path.                                                                       | `rule.get`, `rule.set`                                                                                  |
| The stylesheet has no rule with the selector under the condition, or more than one.                                                      | `rule.get`, `rule.set`                                                                                  |
| Neither `at` nor `file` and `selector` are given.                                                                                        | `rule.get`, `rule.set`                                                                                  |
| `file` is outside the project or in `node_modules`.                                                                                      | the rule commands                                                                                       |
| `file` is neither a `.css` file nor a `.svelte` or `.vue` component.                                                                     | the rule commands                                                                                       |
| A style block of the component has a `lang` other than `css`.                                                                            | the rule commands                                                                                       |
| No rule of the served stylesheet starts at the offset.                                                                                   | `rule.find`                                                                                             |
| The source rule sits inside another rule or under an at-rule other than `@media`, `@supports`, `@container` or `@layer`.                 | `rule.find`                                                                                             |
| The served stylesheet has no source map.                                                                                                 | `rule.find`                                                                                             |
| The map names a relative source and `from` is not given.                                                                                 | `rule.find`                                                                                             |
| `from` is not an absolute path.                                                                                                          | `rule.find`                                                                                             |
| No rule starts where the map points.                                                                                                     | `rule.find`                                                                                             |
| The rule declares the property more than once.                                                                                           | `rule.set`                                                                                              |
| The property is not a property name.                                                                                                     | `rule.set`                                                                                              |
| No stylesheet declares the token.                                                                                                        | `token.set`                                                                                             |
| Several stylesheets declare the token and `file` is not given.                                                                           | `token.set`                                                                                             |
| One stylesheet declares the token more than once.                                                                                        | `token.set`                                                                                             |
| The new value is empty or holds `;`, `{` or `}`.                                                                                         | `token.set`, `rule.set`                                                                                 |
| The new value leaves a comment, a string or a bracket open.                                                                              | `token.set`, `rule.set`                                                                                 |
| The classes are computed and the class is not one CSS module class.                                                                      | `style.get`, `style.set`                                                                                |
| No stylesheet of a Tailwind project imports `tailwindcss`.                                                                               | `style.get`, `style.set`                                                                                |
| No rule of the stylesheets selects the element, or two files hold one that selects it as strongly.                                       | `style.get`, `style.set`                                                                                |
| Tailwind cannot write the property and value under the variant.                                                                          | `style.set`                                                                                             |
| A variant is given for a CSS rule.                                                                                                       | `style.set`                                                                                             |
| `breakpoint` is not a width in px.                                                                                                       | `rule.set`, `style.set`                                                                                 |
| `breakpoint` and `condition` are both given.                                                                                             | `rule.set`                                                                                              |
| A stylesheet does not parse.                                                                                                             | `token.list`, `token.set`                                                                               |
| The rule's stylesheet does not parse.                                                                                                    | the rule commands                                                                                       |
| No `lienzo dev` serves the root.                                                                                                         | the canvas commands, the change commands, `story.list`                                                  |
| The dev server serves no Storybook `index.json`, or one of a version other than 5.                                                       | `story.list`                                                                                            |
| `file` is not a JavaScript or TypeScript file.                                                                                           | `args.get`, `args.set`                                                                                  |
| The file exports no such story as an object or a `meta.story({...})` call.                                                               | `args.get`, `args.set`                                                                                  |
| The story declares no `args`, or computes its `args` object.                                                                             | `args.get`, `args.set`                                                                                  |
| The source computes the arg.                                                                                                             | `args.set`                                                                                              |
| `value` is not a JSON string, number or boolean.                                                                                         | `args.set`, `component.set`                                                                             |
| `at` is an element, not a component, or its file is not JSX.                                                                             | `component.get`, `component.set`                                                                        |
| The source computes the prop.                                                                                                            | `component.set`                                                                                         |
| No canvas is open on the dev server, or more than one is.                                                                                | the canvas commands                                                                                     |
| The canvas does not answer within 5 seconds.                                                                                             | the canvas commands                                                                                     |
| Nothing is selected.                                                                                                                     | `selection.get`                                                                                         |
| The canvas has no frame with the id.                                                                                                     | `frame.screenshot`                                                                                      |
| Chrome is not installed or cannot load the page.                                                                                         | `frame.screenshot`                                                                                      |
| No frame draws two versions of the name.                                                                                                 | `variation.open`                                                                                        |
| The element at `at` states no `data-lienzo-variation`, or its file has no such version.                                                  | `variation.keep`                                                                                        |
| A version to remove stands alone in code, as in a condition, not in a list of siblings.                                                  | `variation.keep`                                                                                        |
| There is no note with the id.                                                                                                            | the note commands that take `id`                                                                        |
| The note is taken or resolved.                                                                                                           | `note.take`                                                                                             |
| The note changed no file, or every file it changed has changed since.                                                                    | `note.undo`, `note.redo`                                                                                |
| The thread of the note has no image or file with the name.                                                                               | `note.copy`                                                                                             |
| `file` exists, is outside the project, or is in `.git` or `node_modules`.                                                                | `note.copy`                                                                                             |
| `file` does not end in the extension of the image or file.                                                                               | `note.copy`                                                                                             |
| The command came through a share.                                                                                                        | `note.copy`                                                                                             |
| The note names no page, or no `lienzo dev` serves the root.                                                                              | `note.screenshot`                                                                                       |
| The list of calls holds a note command.                                                                                                  | `transaction`, `touches`                                                                                |
| `$1` names a call that comes later, or that answers with no element.                                                                     | `transaction`, `touches`                                                                                |
| The root is not in a git repository, or the repository has no commit.                                                                    | the change commands                                                                                     |
| The message is empty.                                                                                                                    | `change.commit`, `change.propose`                                                                       |
| lienzo changed nothing since the last commit.                                                                                            | `change.commit`, and `change.propose` on the default branch                                             |
| A listed file holds changes lienzo did not make.                                                                                         | `change.commit`, `change.propose`                                                                       |
| A listed file still holds versions of an element.                                                                                        | `change.commit`, `change.propose`                                                                       |
| The repository has no `origin` remote.                                                                                                   | `change.propose`                                                                                        |
| gh is not installed, is logged out, or cannot read the repository.                                                                       | `change.propose`                                                                                        |
| git cannot push the branch.                                                                                                              | `change.propose`                                                                                        |

In `element.get`, `classes` is `null` when the class is computed or a spread may
carry it, and `text` is `null` when the element does not hold only text.

## Options

| Flag                | Default                                                                           | Does                                                                                         |
| ------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `--root`            | `.`                                                                               | The project to edit.                                                                         |
| `--class-attribute` | `class` when the project depends on `solid-js`, `vue` or `nuxt`, else `className` | The attribute that holds the classes in JSX. Svelte, Vue and Astro files always use `class`. |

## MCP

```sh
bun src/cli.ts mcp --root ../your-project
```

This serves each command above as an MCP tool on stdio, with the same names and
parameters. A tool call returns the same JSON as text, and marks a refusal as an
error. A screenshot also comes back as an image.

The server tells the agent how to work through the [notes](#notes), so "do the
notes" is enough to start it. The canvas can also start one itself
([canvas.md](canvas.md#start-an-agent-on-each-note)). `--as NAME` sets the name
the canvas shows for the agent. `--commits no` leaves out `change.commit` and
`change.propose`.

To drive a canvas that is not this project's, such as a hosted session, pass its
address:

```sh
bun src/cli.ts mcp --canvas https://site-k3m9.rising.sh/__lienzo/
bun src/cli.ts class.set --canvas https://site-k3m9.rising.sh/__lienzo/ --at src/App.tsx:18:7 --class mt-4
```

`--note ID` says that the calls are work on that note. `lienzo dev --agent`
passes it to the agents it starts, and the canvas then lets one of them at a
time change a file ([architecture.md](architecture.md#two-notes-at-once)).

Each call runs on that canvas, so it joins the canvas's undo history. With
`--canvas`, `--root` is not read and no local project is needed. A session's
address alone opens nothing: the CLI sends the login `lienzo login` saved, and
the session opens for its owner.

A running dev server also serves MCP over HTTP at `/__lienzo/mcp`, for an agent
that cannot start `lienzo mcp`. Calls through either path record as an agent's
edits. [Cloud](cloud.md#let-an-agent-edit) covers access on a hosted or shared
host.
