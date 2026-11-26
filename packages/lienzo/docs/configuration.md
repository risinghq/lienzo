# Configuration

A project configures lienzo with an optional `lienzo.json` at its root, the
folder `--root` names:

```json
{
  "dev": "dev:site",
  "install": "pnpm install --frozen-lockfile",
  "env": ["DATABASE_URL", "PUBLIC_API"]
}
```

A project without the file gets the defaults. lienzo refuses a file that is not
JSON, a field it does not know, or a value of the wrong shape, and names the
field:

```
lienzo.json: Unrecognized key: "devv"
```

| Field     | Default                | What it sets                                                                                                                                                               |
| --------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dev`     | `"dev"`                | The package script `lienzo dev` serves, chosen as the [README](../README.md#run-it) describes for `dev`. lienzo refuses a name other than `dev` that `package.json` lacks. |
| `install` | the lockfile's install | The shell command `lienzo sandbox` installs the project with. See [Sandbox](sandbox.md).                                                                                   |
| `env`     | `[]`                   | The env names `lienzo sandbox` needs set before it installs anything.                                                                                                      |

[config.ts](../src/project/config.ts) reads the file.
