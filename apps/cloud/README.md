# lienzo cloud

lienzo cloud runs hosted canvas sessions. A user signs in with GitHub, picks a
repository the cloud's GitHub App is installed on, and gets the canvas of that
repository in a Docker container. "Proponer cambios" in the canvas opens the
pull request as that user.

```sh
docker build -f packages/lienzo/Dockerfile --target session -t lienzo .
LIENZO_CLOUD_URL=http://localhost:8787 LIENZO_CLOUD_KEY=... \
  GITHUB_CLIENT_ID=... GITHUB_CLIENT_SECRET=... bun run --cwd apps/cloud start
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
| `LIENZO_CLOUD_KEY`      | (required) | 32 bytes in base64 that seal the stored env values.       |
| `LIENZO_CLOUD_VALUES`   | see below  | The file that holds the sealed env values.                |

`LIENZO_CLOUD_VALUES` defaults to `lienzo-cloud/values.json` under
`$XDG_DATA_HOME`, or under `~/.local/share` when that is unset. Make a key with:

```sh
openssl rand -base64 32
```

A key other than the one that sealed the file stops the server at start.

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

## Project env values

A new session reads the folder's
[`lienzo.json`](../../packages/lienzo/docs/configuration.md) at the chosen
branch. When its `env` names a value the cloud has not stored, the cloud shows a
form with each name, its description and its `docs` link, and starts the session
once the values are in ([app.ts](src/app.ts), [pages.ts](src/pages.ts)). A
`lienzo.json` that does not parse stops the session before a container starts.

- Values are stored per repository and folder, for every branch and every user
  who can push there. "Cambiar los valores del proyecto" on the sessions page
  shows the form again; an empty field keeps the stored value.
- No page shows a stored value again. The file holds them sealed with
  AES-256-GCM under `LIENZO_CLOUD_KEY` ([vault.ts](src/vault.ts)).
- The container gets them in its env. Names the cloud sets itself (`GH_TOKEN`
  and the git author and committer) are never asked for, and the cloud's value
  wins.
- Anyone who can push to the repository can read the values, through code they
  push and open in a session.

```sh
bun run --cwd apps/cloud test
```
