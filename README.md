# lienzo

lienzo is a design canvas over a project's real pages. A change on the canvas
patches the source file that made the element, so the design cannot drift from
the code. [packages/lienzo](packages/lienzo/README.md) says what it edits and
how to run it.

This repository is a Bun workspace. Each folder under `packages/` is a package
and each folder under `apps/` is a server that runs one.

| Folder                              | Holds                                                                |
| ----------------------------------- | -------------------------------------------------------------------- |
| [packages/lienzo](packages/lienzo/) | The canvas, the Vite plugin, the CLI and MCP.                        |
| [packages/demo](packages/demo/)     | A React and Tailwind page to open in lienzo, locally or hosted.      |
| [apps/edge](apps/edge/)             | The hosted service on Cloudflare: login, captures, review, sessions. |
| [apps/site](apps/site/)             | The landing page: static HTML and CSS built with Vite.               |

A part moves into its own package when code outside lienzo imports it.

```sh
mise run install
mise run check
```

[Development](packages/lienzo/docs/development.md) lists the commands.
