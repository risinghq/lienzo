# Architecture

lienzo has two programs. The server side runs on Bun inside the project's dev
server, and reads and writes source. The shell is a Solid app in the browser
that draws the canvas. They share one file, [protocol.ts](../src/protocol.ts).

## One edit, end to end

1. `lienzo dev` loads the project and starts its Vite with one plugin added
   ([dev.ts](../src/serve/dev.ts), [plugin.ts](../src/serve/plugin.ts)). A
   project with an `index.html` gets a Vite server that `dev` creates. A project
   without one runs its own `dev` script under Bun, with
   [preload.ts](../src/serve/preload.ts) preloaded. The preload replaces Vite's
   `createServer`, so each server the script creates gets the plugin.
2. The plugin transforms each file a language reads before the framework does,
   and the language stamps it. The JSX stamp
   ([stamp.ts](../src/source/jsx/stamp.ts)) adds `data-lz="file:line:column"` to
   every DOM element, so a node on the page names the tag that made it.
3. The same plugin mounts [middleware.ts](../src/serve/middleware.ts) at
   `/__lienzo/`. It serves the built shell and an API. The shell and the pages
   share an origin, so the shell can reach into its iframes.
4. The shell draws each frame as an iframe
   ([FrameView.tsx](../shell/src/canvas/FrameView.tsx)). A click reads the
   nearest `data-lz` and becomes the selection
   ([selection.ts](../shell/src/state/selection.ts)).
5. An inspector control calls `apply("class.set", …)`
   ([edits.ts](../shell/src/state/edits.ts)), which posts to
   `/__lienzo/api/run`.
6. The middleware runs the command from the registry
   ([registry.ts](../src/commands/registry.ts)). The command reads the file,
   asks [patch.ts](../src/source/patch.ts) for the new text, writes it and
   records the change for undo ([file.ts](../src/commands/file.ts),
   [history.ts](../src/project/history.ts)).
7. Vite sees the file change and hot reloads the frames. A page that only the
   server renders reloads whole: the plugin sends the reload, and the shell adds
   Vite's client to a frame whose page lacks it. The inspector reads the element
   again from source.

The CLI ([cli.ts](../src/cli.ts)) and the MCP server
([mcp.ts](../src/serve/mcp.ts)) enter at step 6 with the same registry.

An edit to a CSS module class writes the stylesheet, not the template
([rule.ts](../src/commands/rule.ts)). [modules.ts](../src/source/modules.ts)
asks the language for the element's `{styles.card}` and the import of `styles`,
and names the stylesheet and the selector. [rules.ts](../src/source/rules.ts)
finds that rule and patches it. It reads the CSS through
[css.ts](../src/source/css.ts), as [tokens.ts](../src/source/tokens.ts) does.

## Languages

A template language is a `Language` ([language.ts](../src/source/language.ts)).
It names the file extensions it reads, stamps a file, and answers `tagAt`: the
element whose opening tag starts at an offset. That element is a `Tag`, with its
name, its text, its class attribute and the CSS module member that attribute
names. Each value comes with the span an edit overwrites, or with the reason it
has none.

`languageOf` picks the language by the file's extension and refuses a file no
language reads. The plugin stamps through it. The patches in
[patch.ts](../src/source/patch.ts) and [modules.ts](../src/source/modules.ts)
and the `element.get` command read through `tagAt`, so no command knows a
language's syntax.

JSX is the one language ([jsx/](../src/source/jsx/)). It serves React and Solid.
[add-a-language.md](add-a-language.md) has the steps to add another.

## The data

| Type       | Is                                                         | Defined in                                      |
| ---------- | ---------------------------------------------------------- | ----------------------------------------------- |
| `Location` | `file:line:column` of an element's `<`.                    | [location.ts](../src/source/location.ts)        |
| `Language` | The extensions a language reads, its stamp and `tagAt`.    | [language.ts](../src/source/language.ts)        |
| `Tag`      | An element's name, text, classes and module member.        | [language.ts](../src/source/language.ts)        |
| `Element`  | One JSX element: offsets of its name, attributes and text. | [elements.ts](../src/source/jsx/elements.ts)    |
| `Patch`    | New file text, or a refusal with its reason.               | [patch.ts](../src/source/patch.ts)              |
| `Token`    | One custom property of a stylesheet: name, value, offsets. | [tokens.ts](../src/source/tokens.ts)            |
| `Command`  | A name, its help, its parameters and `run`.                | [command.ts](../src/commands/command.ts)        |
| `Result`   | What a command returns to any caller.                      | [protocol.ts](../src/protocol.ts)               |
| `Project`  | Root, name, class attribute and whether it uses Tailwind.  | [project.ts](../src/project/project.ts)         |
| `Target`   | A node on the canvas: frame, location and index.           | [selection.ts](../shell/src/state/selection.ts) |

## Folders

```
src/
  cli.ts        the lienzo command
  protocol.ts   what the server and the shell both know
  source/       reads and rewrites source text. No files, no project.
    jsx/        the JSX language: its reader and its stamp
  commands/     one file per command group, and the registry
  project/      the project being edited, its files and its undo history
  serve/        ways in: Vite plugin, HTTP middleware, dev server, MCP,
                and the preload for a project's own dev script
shell/src/
  api.ts        calls to the middleware
  state/        signals: project, frames, selection, view, edits
  canvas/       the surface, a frame, the overlay boxes, the keys
  inspector/    the panel for the selected element
  tokens/       the panel for the design tokens
  toolbar/      the top bar
  parts/        pieces more than one panel draws
fixture/
  react/        a React app on Vite's server, which the tests edit
  solid/        a Solid app its own dev script renders on the server
test/           one file per subject, and canvas.ts, which opens the canvas
                on a fixture
```

Imports point one way: `serve` → `commands` → `source`, with `project` beside
them. `source` imports nothing from the other folders except the attribute name.
The shell imports only `protocol.ts` from `src`.

In the shell, a component reads signals from `state/` and never from another
component.

## Rules the code keeps

- Source is the only state. The shell holds no copy of a class list; it reads
  the file again after each edit.
- An edit changes one span. [patch.ts](../src/source/patch.ts) overwrites the
  attribute value or the text. [tokens.ts](../src/source/tokens.ts) overwrites
  the value of a declaration. [rules.ts](../src/source/rules.ts) overwrites a
  value or inserts one declaration. Each leaves every other byte alone.
- A command that cannot name one span refuses with a reason.
- A new action is a new command in the registry. The canvas, the CLI and the MCP
  server get it at once.
