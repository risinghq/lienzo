# Configuration

A project configures lienzo with an optional `lienzo.json` at its root, the
folder `--root` names:

```json
{
  "dev": "dev:site",
  "install": "pnpm install --frozen-lockfile",
  "env": {
    "DATABASE_URL": {
      "description": "The Postgres database the site reads",
      "docs": "https://example.com/docs/database"
    },
    "PUBLIC_API": { "description": "The API the pages call" }
  }
}
```

A project without the file gets the defaults. lienzo refuses a file that is not
JSON, a field it does not know, or a value of the wrong shape, and names the
field:

```
lienzo.json: Unrecognized key: "devv"
```

| Field     | Default                | What it sets                                                                                                                                                                                                                    |
| --------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dev`     | `"dev"`                | The package script `lienzo dev` serves, chosen as the [README](../README.md#run-it) describes for `dev`. lienzo refuses a name other than `dev` that `package.json` lacks.                                                      |
| `build`   | `"build"`              | The package script `lienzo build` runs, with the stamping plugin added to each Vite build in it. A project without that script builds from its Vite config. lienzo refuses a name other than `build` that `package.json` lacks. |
| `output`  | `"dist"`               | The folder, from the root, where the build writes the site `lienzo snap` serves.                                                                                                                                                |
| `frames`  | one `home` at `/`      | The pages `lienzo snap` captures: `{ "id", "path", "width", "height" }`, 1280 by 800 when a size is left out. `id` names the frame across commits.                                                                              |
| `install` | the lockfile's install | The shell command `lienzo sandbox` installs the project with. See [Sandbox](sandbox.md).                                                                                                                                        |
| `env`     | `{}`                   | The env values the project needs, by name. `lienzo sandbox` refuses to start while one is unset.                                                                                                                                |

A frame may carry `steps`, which act on the page after it loads. The frame is
the state they leave:

```json
{
  "id": "cart-open",
  "path": "/",
  "steps": [
    { "do": "click", "at": "src/Cart.tsx:12:5" },
    { "do": "fill", "at": "src/Search.tsx:8:7", "value": "tea" },
    { "do": "press", "at": "src/Search.tsx:8:7", "key": "Enter" },
    { "do": "click", "at": "src/Item.tsx:4:10", "nth": 1 }
  ]
}
```

`do` is `click`, `hover`, `fill` (with `value`) or `press` (with `key`). `at` is
the `data-lz` stamp of the element, `file:line:column`. A stamp that matches no
element, or several, fails the frame. A component rendered in a list stamps all
its elements alike, and `nth` picks one by its index among them in document
order, counting from 0. The canvas's "Flujo" tab records these steps; see
[Canvas](canvas.md#flows).

Each `env` entry holds a `description` of the value and, optionally, a `docs`
URL that says where to get it. The values stay out of the file. Locally they
come from the shell or the framework's own `.env`.

[config.ts](../src/project/config.ts) reads the file.
