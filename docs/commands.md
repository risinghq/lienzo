# Commands

```sh
bun src/cli.ts <command> [--root DIR] [--class-attribute className|class] [--param value]...
```

```sh
bun src/cli.ts element.get --root fixture --at src/App.tsx:10:7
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

`bun src/cli.ts help` lists every command with its parameters.

## Locations

`--at` is `file:line:column` of the `<` that opens the element, with the file
relative to the project root. Lines and columns count from 1. In the running
site, each DOM element carries its location in a `data-lz` attribute.

## The commands

| Command        | Parameters    | Does                                                  |
| -------------- | ------------- | ----------------------------------------------------- |
| `element.get`  | `at`          | Reads the tag, the class list and the text.           |
| `class.set`    | `at`, `class` | Adds a class, replacing the classes it overrides.     |
| `class.remove` | `at`, `class` | Removes a class.                                      |
| `text.set`     | `at`, `text`  | Replaces the text of an element that holds only text. |

`class.set` asks Tailwind which classes conflict. `p-8` replaces `p-2` and
`px-4`, and keeps `md:p-3`.

## Results

A command prints one JSON object and exits 0, or 1 when it refuses. A bad
argument exits 2.

```json
{ "ok": true, "changed": ["src/App.tsx"] }
{ "ok": false, "reason": "className of <h1> is computed, not a literal" }
```

A command refuses instead of guessing. The reasons:

| Case                                                                     | Command                     |
| ------------------------------------------------------------------------ | --------------------------- |
| No element starts at the location. The file changed.                     | all                         |
| The class attribute is an expression, such as `cn(...)` or a variable.   | `class.set`, `class.remove` |
| The element has no class attribute and spreads props that may carry one. | `class.set`, `class.remove` |
| The element holds elements or expressions, not only text.                | `text.set`                  |
| The new text holds `{`, `}`, `<` or `>`.                                 | `text.set`                  |

In `element.get`, `classes` is `null` when the class is computed, and `text` is
`null` when the element does not hold only text.

## Options

| Flag                | Default                                                          | Does                                  |
| ------------------- | ---------------------------------------------------------------- | ------------------------------------- |
| `--root`            | `.`                                                              | The project to edit.                  |
| `--class-attribute` | `class` when the project depends on `solid-js`, else `className` | The attribute that holds the classes. |

## MCP

```sh
bun src/cli.ts mcp --root ../your-project
```

This serves each command above as an MCP tool on stdio, with the same names and
parameters. A tool call returns the same JSON as text, and marks a refusal as an
error.
