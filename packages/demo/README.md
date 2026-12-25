# lienzo demo

Kamata, a made-up shop that prints Edo woodblocks: a React and Tailwind app to
edit in lienzo. It is the one folder of this repository that holds an app, so
`lienzo link` picks it.

```sh
bun install
cd packages/demo
lienzo dev
```

| Page             | Shows                                              |
| ---------------- | -------------------------------------------------- |
| `/`              | The shop: a hero, a grid of prints and a statement |
| `/prints/shower` | One print and its order button                     |
| `/studio`        | The orders of the day, and the week in a chart     |

The scans in `src/prints` are from the
[Open Access](https://www.metmuseum.org/hubs/open-access) collection of The
Metropolitan Museum of Art, cropped to the image.
