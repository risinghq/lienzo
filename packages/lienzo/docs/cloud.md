# Cloud

`lienzo.rising.sh` runs lienzo for a project you registered, with no checkout on
your machine. You sign in with GitHub, link a repository, and open its canvas in
a browser.

```sh
lienzo login
lienzo link
```

`lienzo link` prints the project's page,
`https://lienzo.rising.sh/project/<id>`.

## Sign in

`lienzo login [--edge URL]` signs in with GitHub's device flow: it prints a code
and a URL, and waits while you confirm. The GitHub token stays in the process.
lienzo trades it for its own token and saves that to `~/.config/lienzo/token`,
readable by you alone. `--edge` names another service than
`https://lienzo.rising.sh`.

A browser signs in at `/_cloud/login`. The service sets a cookie that lasts
eight hours. "Sign out", in the menu under your picture, clears it.

Hosted sessions cost money by the hour, so the service is for the people of one
GitHub account, which the Worker's `TEAM` variable names. A person who can see
the App's installation on that account is a member. Each sign-in asks GitHub
again. Anyone else is told so in the browser and is not signed in there.
`lienzo login` gives them a token all the same, which shares their own dev
server and opens no session.

## Add a project

`/app` lists your projects, the one opened last first. "Add project" shows your
GitHub account and every other one the lienzo App is installed on. Choose an
account to see its repositories that you and the App can both read, the one
pushed to last first. An account without the App offers to install it, and
"Another account" installs it on an organization. While the App is private on
GitHub, only its owner can install it, so the page says that instead. The App's
Setup URL is `/app/new`, so GitHub returns there with the new account chosen.

Choose a repository to add it. Nothing is written to it: the service keeps the
project's settings and frames.

The service reads the default branch and looks for apps by the
[same detection](#link-a-project) `lienzo link` uses. A repository with several
asks which one to open, and each is a project of its own. The project starts
with its stack's settings and a first list of frames.

The list of repositories comes from your own GitHub token, which the browser
holds in a second cookie, `__Host-lienzo-gh`, for the same eight hours. It shows
up to 1000 for each installation.

## Sample

`POST /sample` needs no sign-in. It starts a session of the repository the
Worker's `SAMPLE` variable names, as `owner/name@sha`, and redirects the visitor
to its canvas through a grant link. The session starts without a GitHub token,
so the repository must be public, and nothing a visitor does reaches GitHub.
Edits stay in the session. The Worker starts at most 20 sample sessions an hour
and answers 429 beyond that. Without `SAMPLE` the route answers 404.

## Link a project

`lienzo link [--yes]` reads the `origin` remote of the current checkout, which
must be on GitHub. It picks the folder you stand in when lienzo knows its stack,
and otherwise the shallowest folder that has one. It prints what it found and
asks before it registers the project. `--yes 1` skips the question.

A folder has a stack when its `package.json` depends on the framework and the
folder holds an app of it: `index.html` or `vite.config.*` for Vite, `app/` or
`pages/` for Next, `app.vue`, `pages/` or `nuxt.config.*` for Nuxt, `src/pages/`
or `astro.config.*` for Astro, and `src/routes/` or `svelte.config.*` for
SvelteKit. A package that only depends on a framework, as lienzo's own does for
its fixtures, has none.

A `lienzo.json` the folder holds is the project's config. Otherwise the detected
config is sent.

## Open a project

`/project/<id>` is the owner's page. "Open canvas" opens the default branch. The
list under it holds the other branches, the one committed to last first, each
with its open pull request. GitHub answers up to 100 at a time, so in a larger
repository the search field asks GitHub for the rest.

Opening a branch starts a session at its latest commit and sends you to
`/session/<id>`. The page marks the step the container is on: get a machine,
clone, install, start the dev server. It asks `GET /session/<id>/step` for it,
which the container's own server answers. The page shows the canvas once it
runs, and gives the reason when the project does not start.

The canvas runs in its own container at `<repo name>-<4 characters>.rising.sh`,
such as `site-k3m9.rising.sh`. The session belongs to the login that opened it,
and only that login sees the page. The page's "Propose" button asks for a title
and opens a pull request with what you changed in the canvas. The pull request
targets the branch you opened and credits your GitHub login.

The frames you add, move or remove in a session stay in the project, and the
next session starts with them.

"Settings" holds the script that starts the dev server and the install command.
Without an install command, the lockfile decides it. "Remove project" deletes
the project's settings and frames, and leaves the repository as it is.

A session reaches GitHub and the package registries, and no other site. A
project that reads from one shows its empty state until its owner adds the site
under "Network" in the settings. The list applies from the next session on. It
is not part of `lienzo.json`, so neither a repository nor an agent can add to
it. The project's code can also send data to a site on the list.

A repository that commits a `lienzo.json` keeps its settings and frames in that
file, and the service then stores neither.

A session lasts as long as its container. The container stops after 10 minutes
in which nobody loaded a page or ran a command, after 8 hours in any case, and
when the service is updated. The host then answers 410, with a page that links
back to your projects.

What you changed and did not propose stays in the project as a draft, one for
each branch. The service saves it each minute and when the session ends, so a
crash or an update loses a minute at most. Opening the branch again starts from
the commit you changed and puts the changes back. The undo history starts empty.
The project's page lists the drafts, and "Discard" deletes one. Proposing
deletes it too. A draft leaves out what the install and the dev server wrote
while the session started, such as a lockfile.

A pull request starts from the commit the session opened, not from the newest
one of its branch. So it never undoes what was merged meanwhile, and GitHub
shows a conflict when the two touch the same lines.

A login has one session open at a time. Opening a project while another session
runs offers that session, or ends it and opens the project. In a calendar month,
in UTC, a login has 60 container hours and all sessions together have 100. Once
either is used, no session opens until the 1st, and the ones already open run on
to their own end. [hours.ts](../../../apps/edge/src/records/hours.ts) holds the
limits.

The page's "Share" menu copies a link for someone who views or edits, or the
command that connects Claude Code to the session. "Revoke all links" ends every
one of them, whoever holds it ([roles](#roles-and-revocation)).

The host name is not a secret. The edge opens a session host to two callers:

- A browser holding the host's cookie, `__Host-lz-session`. The session page
  frames a grant link, `/__lz/enter?grant=...`, which the edge signs for one
  host and for one minute. Following it sets the cookie for that host alone, for
  eight hours, and redirects to the canvas.
- The session's owner, signed in with the token `lienzo login` saved. Any other
  caller gets 403.

A session host runs the project's own code, and it sits under `rising.sh`, so it
can set a cookie for every sibling host. The login cookie is `__Host-lienzo`:
the browser refuses that name when it carries a `Domain`, so a session cannot
plant a login for `lienzo.rising.sh`. A session host can still read cookies
other `rising.sh` sites set with a `Domain` attribute.

An agent reaches a session with `lienzo mcp --canvas` and the session's
`https://<repo name>-<4 characters>.rising.sh/__lienzo/` address. The CLI sends
the saved login token to hosts beside the edge, and to no other host. Its edits
join the session's undo history ([commands.md](commands.md#mcp)).

A session container gets no secrets. It clones the repository with a token that
reads that one repository's contents.

### What a session keeps

For 30 days the service keeps how lienzo did in a session: how long the clone,
the install, the dev server's start and each command took, how long an edit took
to show, that something went wrong and where in lienzo's own code, and why a
command was refused, without the names and paths in the reason. These records
hold no text of the project, except what you send with "Send" in the canvas's
["Problems"](canvas.md#problems) tab: your words and the problems listed there.

A draft holds the whole text of the files you changed, in the service's private
R2 bucket. It is deleted 30 days after it was last saved, by a lifecycle rule of
the bucket on the prefix `drafts/`, and at once when you propose it, discard it
or remove the project.

`bun run timeline` in `apps/edge` lists the last sessions, and with a session's
label it shows each event of that one and why it ended. `lienzo dev` on your own
machine sends nothing.

## Share a dev server

`lienzo dev --share 1` opens the running dev server to a designer. It needs
`lienzo login`. The command prints a `share` link, such as
`https://site-k3m9.rising.sh/__lz/enter?grant=...`. The link signs the designer
in to that host for 8 hours, and it works for 24 hours. The command also prints
a `viewer` link of the same shape, for a reviewer who only looks
([roles](#roles-and-revocation)).

No container runs. The command keeps a websocket open to the edge, and the edge
relays each request the designer's browser makes to your dev server, then
returns the answer. Event streams and the page's own websockets travel on the
same connection, so hot reload reaches the designer: an edit writes to your
checkout and shows in the designer's frames at once. The edge drops the
designer's `Cookie` and `Authorization` headers before the request reaches your
server, and the command rewrites a redirect to your server's own origin into a
path.

A dropped socket reconnects with backoff. While it is down, the host
answers 502. The relay buffers every body that is not an event stream. A
`lienzo` too old to carry the page's websockets gets 501 for them, and its
designer sees an edit on reload.

A designer with an editor link sends a change for review from the canvas's
Changes panel. The command is `change.commit` or `change.propose`, which writes
to your checkout, and `change.propose` also pushes your branch and opens a pull
request as you. The command asks on your terminal before it runs it:

```
designer asks for change.propose: "Wider button". Accept? [y/N]
```

`y` runs it, and the designer's panel shows the pull request. Anything else, or
a terminal that is not interactive, answers the designer that you did not accept
it. An agent on the MCP endpoint gets the same question. Edits to your files
need no question.

An editor's browser runs your page's JavaScript. A viewer's browser does not.

## Viewer frames

A viewer's canvas draws each frame from a mirror of the page, not from the page.
`GET /__lienzo/api/role` tells the canvas its role, and a viewer gets mirrors.

For each frame a viewer has open, the edge tells the `lienzo dev --share 1`
process to watch it. The process loads the frame's path at the frame's size in
its own headless Chrome and sends the page as markup: one snapshot, then a batch
of changes each time the page changes. The edge passes each packet to the
viewers watching that frame. A hosted session does the same in its container,
and each viewer's socket reaches it there. The viewer's canvas applies the
packets to an `iframe` with `srcdoc`. A frame nobody watches costs nothing. A
path that leads to another server is refused, since the machine that draws the
frame may reach servers the viewer cannot.

The markup holds no script, no `on*` attribute, no frame and no `javascript:`
URL, and the `iframe` allows scripts only from the canvas's own origin, so a
viewer runs none of your page's code. Styles, images and fonts load through the
relay as for any request. A canvas element travels as the image it shows when
the snapshot is taken, and a pseudo-state such as `:hover` does not travel.

A frame is named by `<width>x<height>:<path>`.

## Let an agent edit

A session host and a shared dev server serve an MCP endpoint at `/__lienzo/mcp`,
over HTTP. An agent that cannot run a process beside the project connects to it.
`lienzo dev --share 1` prints the `mcp` address and a `token`. For a hosted
session, "Copy command for Claude Code" in the page's "Share" menu holds both.
Another agent gets the pair from `POST /hosts/<id>/link` with the role `agent`.

The agent sends `Authorization: Bearer lza_...`. The token opens `/__lienzo/mcp`
on its own host and nothing else, and it lasts 8 hours. Revoking the host ends
it sooner.

Every edit records who made it. The edge sets `x-lienzo-actor` on each request
it relays: `agent` for an agent token, and nothing for a browser, so a designer
cannot claim to be an agent. `lienzo mcp` sends its commands as an agent.
`history.list` returns each step with `by`, `human` or `agent`.

## Roles and revocation

A link, a cookie and an agent token each carry the host, a role and the host's
epoch. The role decides what the edge forwards:

| Role     | Gets                                                                                                                 |
| -------- | -------------------------------------------------------------------------------------------------------------------- |
| `editor` | Everything on the host.                                                                                              |
| `viewer` | `GET` and `HEAD`, and `POST /__lienzo/api/person`, which says where they point. No commands, no MCP, no agent token. |
| `agent`  | `/__lienzo/mcp` only.                                                                                                |

A viewer opens one websocket, `/__lz/mirror`, and an agent opens none. A page of
another site, another session included, cannot write to the host or open a
websocket on it with the designer's cookie.

`POST /hosts/<id>/link` takes `{role}`, `editor` by default, and returns a new
link of that role for the owner of a session or a share. The role `agent`
returns `{mcp, token}` instead. `POST /hosts/<id>/revoke` raises the host's
epoch, so every link, cookie and token issued before it stops opening the host,
and ends every websocket and event stream open on it. The owner mints new links
afterwards. Both calls need the owner's CLI token or sign-in.

The object behind a host, a `ShareRoom` or a `SessionRunner`, keeps the epoch
and refuses a request whose cookie or token has an older one. The cookie and the
token name that object, so the edge forwards their requests without a registry
lookup.

### The name on a link

The link that a session's page opens carries its owner's GitHub login, and so
does the cookie that replaces it. A link you send carries none, so whoever
follows it is a guest. "Sign in with GitHub" in the canvas's list of people
takes them to `/join` on the service's own host, which asks before it tells the
canvas who they are. They return with the same role and their login. This needs
no membership.

The edge tells the dev server who sends each request in `x-lienzo-who`, and
drops that header from what a browser sends.

## Who may do what

| Caller              | May                                              |
| ------------------- | ------------------------------------------------ |
| Anyone              | Read a blob by its hash, and sign in.            |
| A signed-in login   | Own projects, share a dev server, propose edits. |
| A member            | Everything above, start sessions, read a review. |
| The service's token | Everything above, and run jobs and checks.       |

A login reads a repository when the GitHub App is installed on it and the login
has access to it on GitHub. A page sends a visitor to sign in, and an API call
with no login answers 401.

A login presents its CLI token as `Authorization: Bearer lz_...`, or the browser
sends its cookie.

## Endpoints

| Route                          | Does                                                                                          |
| ------------------------------ | --------------------------------------------------------------------------------------------- |
| `GET /join?as=<claim>`         | Asks a guest whether the canvas may show their GitHub login.                                  |
| `GET /cli`                     | Returns the GitHub App's `clientId` for the device flow.                                      |
| `POST /cli/token`              | Takes `{accessToken, label?}` and returns `{token, login}`.                                   |
| `POST /projects`               | Takes `{repo, root?, config?}` and returns `{ok, id, url}`.                                   |
| `GET /projects`                | Lists your projects.                                                                          |
| `GET /projects/<id>`           | Shows one of your projects.                                                                   |
| `POST /sessions`               | Takes `{repo, sha}` and returns `{ok, id, url}` of a running canvas. See the refusals below.  |
| `POST /sessions/<id>/end`      | Stops your session and frees your place for another.                                          |
| `POST /sessions/<id>/proposal` | Opens a pull request from the session's changes. Takes `{base, branch, title, body?}`.        |
| `POST /shares`                 | Takes `{name}` and returns `{ok, id, link, connect}`. `connect` is the developer's websocket. |
| `POST /hosts/<id>/link`        | Takes `{role?}` and returns `{ok, link}`: a new link to your session or share.                |
| `POST /hosts/<id>/revoke`      | Ends every link, cookie and token issued for your session or share so far.                    |
| `POST /proposals`              | Takes `{repo, base, branch, title, body?, files}` and returns `{ok, url}`.                    |
| `GET /review/<base>/<head>`    | Shows what the head capture changed against the base.                                         |

A proposal's `files` are [changes](../src/checkout/change.ts): text, base64
bytes, or a deletion. They become one commit, and its branch is made once GitHub
has accepted every file.

The service's token alone may call these:

| Route                  | Does                                                                                                 |
| ---------------------- | ---------------------------------------------------------------------------------------------------- |
| `POST /jobs`           | Takes `{project, sha, steps}`, captures the commit in a container and returns its manifest's commit. |
| `POST /checks`         | Takes `{repo, base, sha, on?}` and places a check run on `on`, which links the review.               |
| `PUT /blobs`           | Stores PNG bytes and returns their hash.                                                             |
| `GET /blobs/<hash>`    | Returns the PNG. It needs no token, since an image tag cannot send one.                              |
| `PUT /manifests/<sha>` | Stores a manifest, which must name that commit.                                                      |
| `GET /manifests/<sha>` | Returns the manifest.                                                                                |

A job of a `project` runs in the project's folder with its stored settings. A
job can name a `repo` URL instead, and then finds only the `lienzo.json` that
the repository commits at its top. A commit holds one capture: a later job
replaces it.

A refusal carries its reason as the body. `POST /sessions` answers
`{ok, reason, open?}` instead: 409 when you have a session open, with its id in
`open`, 429 when the month's hours are used, and 422 when the project does not
start.
