# lienzo cloud

lienzo cloud runs hosted canvas sessions. A user signs in with GitHub, picks a
repository the cloud's GitHub App is installed on, and gets the canvas of that
repository in a Docker container. "Proponer cambios" in the canvas opens the
pull request as that user.

```sh
docker build -f packages/lienzo/Dockerfile -t lienzo .
LIENZO_CLOUD_URL=http://localhost:8787 GITHUB_CLIENT_ID=... GITHUB_CLIENT_SECRET=... \
  bun run --cwd apps/cloud start
```

The sessions page is then at `http://localhost:8787/_cloud/`.

## Settings

| Env                     | Default    | Meaning                                                   |
| ----------------------- | ---------- | --------------------------------------------------------- |
| `LIENZO_CLOUD_URL`      | (required) | The public URL. The GitHub login returns to its callback. |
| `LIENZO_CLOUD_PORT`     | `8787`     | The port the server listens on.                           |
| `LIENZO_IMAGE`          | `lienzo`   | The image a sandbox runs in.                              |
| `LIENZO_CLOUD_SESSIONS` | `4`        | How many sessions the server runs at once, across users.  |
| `GITHUB_CLIENT_ID`      | (required) | The GitHub App's client ID.                               |
| `GITHUB_CLIENT_SECRET`  | (required) | The GitHub App's client secret.                           |

## The GitHub App

The App needs these settings:

- Callback URL: `LIENZO_CLOUD_URL` followed by `/_cloud/callback`.
- "Expire user authorization tokens" on.
- Repository permissions: Contents read and write, Pull requests read and write,
  Metadata read.

A user sees the repositories the App is installed on that they can push to.

## How a session runs

1. The login uses PKCE ([app.ts](src/app.ts), [github.ts](src/github.ts)). The
   session lasts as long as the user's token, 8 hours.
2. A new session starts a container from `LIENZO_IMAGE`
   ([docker.ts](src/docker.ts)). The container clones the branch with the user's
   token, then runs [`lienzo sandbox`](../../packages/lienzo/docs/sandbox.md) on
   the chosen folder.
3. "Abrir" sets the `lienzo_open` cookie. Every path outside `/_cloud/` is then
   proxied to that session's container ([proxy.ts](src/proxy.ts)), so the
   project's pages keep their own URLs. The proxy sends the container's own
   address as Host and Origin, passes event streams as they arrive, tunnels
   WebSockets, and strips the cloud's cookies.

The user's token is in the container's env as `GH_TOKEN`, so the project's own
code can read it. It reaches only the repositories both the user and the App can
reach, and it expires with the session.

Sessions live in memory. A restart removes every container the cloud started,
which carry the `lienzo.cloud` label.

```sh
bun run --cwd apps/cloud test
```
