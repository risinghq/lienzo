# Sandbox

`lienzo sandbox` runs a project in a container, for a hosted session:

```sh
lienzo sandbox --root /work/repo/sites/linear --port 8080
```

```
canvas  http://localhost:8080/__lienzo/
```

It runs these steps in order, in [sandbox.ts](../src/sandbox/sandbox.ts):

1. It reads the project's [settings](configuration.md).
2. It refuses when an env name the config lists is not set, before it installs
   anything.
3. It installs the project's dependencies.
4. It starts the dev server as `lienzo dev` does.
5. It opens the dev server on `--port` on every interface, so a published port
   reaches it whatever address the framework binds.

It exits with the dev server's exit code.

## Install

The install runs in the nearest folder at or above `--root` that holds a
lockfile, up to the repository's top, so a workspace app installs at the
workspace's root ([install.ts](../src/checkout/install.ts)):

| Lockfile                      | Command                         |
| ----------------------------- | ------------------------------- |
| `bun.lock` or `bun.lockb`     | `bun install --frozen-lockfile` |
| `package-lock.json`           | `npm ci`                        |
| `pnpm-lock.yaml`, `yarn.lock` | refused; set `install`          |

When `bun.lock` lists the project's folder as a workspace, the install takes
only that workspace, the ones it depends on, and the root
(`--filter ./ --filter ./sites/linear`). In lienzo's own repository, that is 5 s
in place of 24. A project that imports a package it does not declare, which only
another workspace brings, needs `"install": "bun install --frozen-lockfile"`.

An `install` in the settings replaces the lockfile's command and runs with
`sh -c` in the lockfile's folder, or in `--root` when there is no lockfile. It
is the command that makes a fresh clone ready to run, so a project that also
generates code or fetches data says so there:

```json
{ "install": "bun install --frozen-lockfile && bun run codegen" }
```

## The image

The [Dockerfile](../Dockerfile) builds an image with Bun, Node, git, `gh` and
`lienzo` on the `PATH`. Build it from the repository's root:

```sh
docker build -f packages/lienzo/Dockerfile --target session -t lienzo .
```

It runs as Node's image's user `node`, uid 1000, in `/work`. Git refuses to
clone a mounted repository another uid owns. Clone the project inside the
container and start the sandbox:

```sh
docker run --rm -p 127.0.0.1:8080:8080 -v "$PWD/landing-pages:/src:ro" lienzo \
  sh -c 'git clone --depth 1 file:///src repo && lienzo sandbox --root repo/sites/linear --port 8080'
```

The canvas is then at `http://localhost:8080/__lienzo/` on the host.
