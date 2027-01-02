# Architecture

lienzo has two programs. The server side runs on Bun inside the project's dev
server, or beside Next's server, and reads and writes source. The shell is a
Solid app in the browser that draws the canvas. What they say to each other is
in [protocol.ts](../src/protocol.ts). A third, the edge in `apps/edge`, hosts
sessions and shares; see [cloud.md](cloud.md).

## The layers

[layers.ts](../../../scripts/layers.ts) lists the layers of the three programs,
and the few modules of `src` that the shell and the edge may import.
`bun run lint` fails when a module imports from a layer above its own, when
modules import each other in a circle, and when a new module has no layer.

The folders of the server side, the highest layer first:

| Folder                        | Holds                                                                |
| ----------------------------- | -------------------------------------------------------------------- |
| `cli.ts`, `job`               | The programs a person or the edge starts.                            |
| `session`, `sandbox`, `bench` | A hosted session, the room a job runs in, and the measurements.      |
| `serve`                       | The dev server with the canvas, its API and the MCP server.          |
| `attend`                      | The agent that works on notes.                                       |
| `client`, `share`             | Reaching a running canvas from another process, or from outside.     |
| `commands`                    | Each command, from its parameters to its change.                     |
| `capture`, `mirror`           | Pictures of a branch, and the page a viewer watches.                 |
| `media`, `cloud`, `checkout`  | The browser that draws pages, signing in to the edge, and the clone. |
| `project`, `bridge`           | One project's settings, history and notes; what runs in a page.      |
| `source`                      | Reading and patching text in each language. It knows of no project.  |
| `protocol.ts`, `step.ts`      | The shapes that the shell and the server side share.                 |

The folders of `apps/edge/src`, the highest layer first:

| Folder                  | Holds                                                                 |
| ----------------------- | --------------------------------------------------------------------- |
| `worker.ts`, `index.ts` | The routes put together, and the classes that Cloudflare runs.        |
| `routes`                | What each address answers, and who may call it.                       |
| `hosts`                 | The names a canvas is reached by, its relay, its shares and its room. |
| `sessions`              | One hosted session: its container, its end, its hours and its draft.  |
| `captures`              | The jobs that draw a branch, and the review they post.                |
| `people`                | Signing in, and the account page.                                     |
| `views`                 | The pages the edge draws.                                             |
| `github`                | Calls to GitHub, and who may reach a repository.                      |
| `records`               | What is stored: the database, drafts, hours and events.               |
| `lib`                   | Helpers that know nothing of the service.                             |

## One edit, end to end

1. `lienzo dev` loads the project and starts its Vite with one plugin added
   ([dev.ts](../src/serve/dev.ts), [plugin.ts](../src/serve/plugin.ts)). It runs
   a Bun process in the project's root, with
   [preload.ts](../src/serve/preload.ts) preloaded. The preload replaces Vite's
   `createServer`, so each server the process creates gets the plugin. Vite's
   own command takes `createServer` from an inner file, so the preload also
   rewrites that one import in Vite's `cli.js`. `serverOf` picks the process
   from the project's `dev` script, which runs as it is. With none, it runs
   [vite.ts](../src/serve/vite.ts), which creates Vite's server from the
   project's config. A Nuxt project gets [nuxt.ts](../src/serve/nuxt.ts), which
   runs the project's own Nuxt CLI; see [Nuxt](#nuxt). A Next project runs no
   Vite, and gets Next's own CLI under Node with a hook instead; see
   [Next](#next). The process runs with `NODE_ENV=development` whatever `dev`
   inherits, because Astro turns hot updates off under `test` or `production`.

   A script may start its server through other processes, which pass on only the
   environment. So the preload runs in every Bun process of the script, and one
   that serves pages connects to a socket `dev` opened, whose address the
   environment holds ([channel.ts](../src/serve/channel.ts)). `dev` prints the
   address of the first HTTP server that answers lienzo's API, and stops a
   script that has none within five minutes. It closes the socket to stop: the
   process closes its servers and exits, and a script that still runs after four
   seconds gets SIGTERM.

   A response of the dev server loses the headers that forbid a frame to hold
   its page ([framing.ts](../src/serve/framing.ts)). The whole content security
   policy goes, because it also limits what the framed page may load. A policy
   in a `<meta>` tag stays.

2. The plugin transforms each file a language reads before the framework does.
   [stamp.ts](../src/source/stamp.ts) adds `data-lz="file#key"` to every element
   the language marks as drawn by the browser, so a node on the page names the
   tag that made it; see [Elements that last](#elements-that-last). In React it
   also marks each component's tag; see [Component props](#component-props).
3. [canvas-plugin.ts](../src/serve/canvas-plugin.ts) mounts
   [middleware.ts](../src/serve/middleware.ts) at `/__lienzo/`, ahead of the
   framework's own checks and outside the site's base. It serves the built
   shell, an API and the bridge script ([page.ts](../src/bridge/page.ts)), which
   the plugin also injects into each page's `<head>`. Each route of the API
   names its method and who may call it in [routes.ts](../src/serve/routes.ts),
   and [caller.ts](../src/serve/caller.ts) settles once who sends a request.
4. The shell draws a frame as an iframe while its page runs, and as a picture
   otherwise ([FrameView.tsx](../shell/src/canvas/FrameView.tsx)); see
   [Pictures of pages](#pictures-of-pages). It never reads a page's DOM. It and
   the bridge talk by `postMessage`, in the messages
   [protocol.ts](../src/bridge/protocol.ts) defines: the shell asks (`count`,
   `layers`, `computed`, `matched`, `components`, `track`, `pseudo`,
   `animations`, `scrub`, `playback`, `still`, `show`) and the bridge tells
   (`ready`, `drawn`, `changed`, `variations`, `hover`, `select`, `boxes`,
   `key`, `wheel`, `scroll`). `ready` says that the bridge listens, and `drawn`
   that the page shows something. A question waits for `drawn`, because an app
   is empty until its scripts ran. A click in the page reads the nearest
   `data-lz` and becomes the selection
   ([hearing.ts](../shell/src/state/hearing.ts),
   [selection.ts](../shell/src/state/frames/selection.ts)). Each side accepts
   only messages from the other's window and origin. A same-origin page that
   lacks the bridge gets it from the shell.
5. An inspector control calls `apply("class.set", …)`
   ([edits.ts](../shell/src/state/source/edits.ts)), which posts to
   `/__lienzo/api/run`. Edits, undo and redo are sent one at a time, each after
   the answer to the one before.
6. The middleware runs the command from the registry
   ([registry.ts](../src/commands/registry.ts)). The command reads the file,
   asks [patch.ts](../src/source/patch.ts) for the new text, writes it and
   records the change for undo ([file.ts](../src/commands/file.ts),
   [history.ts](../src/project/history.ts)).
7. Vite sees the file change and hot reloads the frames. A page that only the
   server renders reloads whole: the plugin sends the reload, and the shell adds
   Vite's client to a frame whose page lacks it, at the `client` address that
   the middleware reports in the project's info. The inspector reads the element
   again from source. The shell sends the reads of one tick as one list to
   `/__lienzo/api/read` ([api.ts](../shell/src/api.ts)), because each request
   from a shared canvas crosses the relay. That route runs only the commands
   marked `reads`, so an edit or a commit goes through `run` alone.

The CLI ([cli.ts](../src/cli.ts)) and the MCP server
([mcp.ts](../src/serve/mcp.ts)) enter at step 6 with the same registry.
[running.ts](../src/client/running.ts) owns the file in which `dev` names the
canvas of a root. When one is named, the CLI and the MCP server post the command
to that canvas's API instead, so the edit joins its undo history. `--canvas URL`
names a canvas on another machine, such as a hosted session, and skips the local
project.

The middleware also sets the project's `site`, the origin of each request it
runs. [story.ts](../src/commands/story.ts) fetches Storybook's `index.json` from
it, so `story.list` reads the stories the running `storybook dev` serves, not a
guess at its config. It fetches nothing for a project that does not declare
Storybook, because Next would spend seconds building its 404 page. lienzo does
not render stories: a story frame is Storybook's own preview page, and the
preload stamps it like any Vite page. [source/story.ts](../src/source/story.ts)
edits a story's args in the stories file, so Storybook's own hot reload redraws
the frame. It reads only the literals of the story's own `args` object.
Storybook gives those precedence over `meta`'s args, so each is the value the
frame renders.

A command that reads the canvas, such as `selection.get`, asks it through the
project's `ask`, which only the middleware sets.
[canvases.ts](../src/serve/canvases.ts) holds each open canvas's event stream at
`api/events` and sends it the question. The shell's
[channel.ts](../shell/src/channel.ts) answers from its state with a post to
`api/answer`. Two open canvases hold two selections, so a question to more than
one is refused, not guessed. `frame.screenshot` asks for the frames and draws
the frame's `url` in headless Chrome
([screenshot.ts](../src/media/screenshot.ts)), so the dev server needs no
address of its own for the site.

### The state of a page's data

A frame can hold its page's data loading, empty or failed.
[data.ts](../src/bridge/data.ts) wraps `fetch` and `XMLHttpRequest` in the page,
so it must run before the page's scripts. The Vite plugin puts the bridge first
in the page, and [early.ts](../src/serve/next/early.ts) does so for Next.

The state travels in the window's name. The page can read that at once, before
any message from the canvas, it stays when the page reloads, and it leaves the
address the page sees alone. The browser that draws pictures names its window
the same way. The state lists the requests it applies to, because a page that
fails its first request never makes the ones after it, so it could not find them
itself.

A frame that shows a saved flow carries the steps the same way, and
[play.ts](../src/bridge/play.ts) plays them once the page has loaded. The name
also holds how many steps are done, so a flow goes on in the page that one of
its steps opened. A reload starts it again. The browser that draws pictures
reads from the name when the flow is over.

### The people at a canvas

[people.ts](../src/serve/people.ts) knows who has a canvas open, on the same
stream. Each shell posts its name, pointer and selection to `api/person`, and
the others get them as events:

| Event    | Holds                     | Sent when                       |
| -------- | ------------------------- | ------------------------------- |
| `people` | Everyone but the receiver | It connects, or one comes, goes |
| `person` | One person                | They move, select or rename     |

A canvas is known to the server by its secret id, and to the others by a number.
A viewer opens the stream with `viewer`: it gets these two events alone, and is
no canvas that a question goes to.

The edge says who sends each request in `x-lienzo-who`: `@` and a GitHub login
it verified, or `link` for someone who only followed a link. The server puts the
login over whatever name the shell posts, and marks the others with `guest`
([agent.ts](../src/client/agent.ts)). A dev server reached without the edge gets
no such header, and `api/role` then gives the shell git's `user.name`.

A pointer crosses screens as an element and a share of its box
([pointer.ts](../src/bridge/pointer.ts)). The shell that gets it asks its own
page for the box of that element, as it does for a note's pin. The shell
([people.ts](../shell/src/state/features/people.ts)) has one post on its way at
a time, at most ten a second, and none while nobody else is there.

### The history

One log holds what was done to a project ([log.ts](../src/project/log.ts)). An
entry is an edit, a canvas step, an undo, a redo, or the point where undo stops.
Entries are only added, and everything else follows from reading them in order:

```text
                      ┌─> reach.ts    what undo and redo reach
log.ts ─ follow(entry)┼─> ledger.ts   which texts of a file are lienzo's work
                      └─> steps()     the list a person reads
```

[history.ts](../src/project/history.ts) adds the entries and follows each one. A
server that starts follows the entries of the log and stands where the last one
stopped, so undo, redo and `change.commit` need no state of their own on disk.

These hold:

- An entry names the texts of a file before and after it by their digests. A
  text is kept once, whichever entries name it.
- An undo is refused over a file that is not as the edit left it. All files are
  checked before any is written.
- `returnTo` compares each file that a later step touched with its text after
  the step, and records the difference as an edit. So it needs no chain of undos
  and works over a file changed by hand.
- The work of an agent on a note is one entry, though it edits with its own
  tools too: when its run ends, [turn.ts](../src/project/turn.ts) reads the
  texts it began and ended with from the snapshots. A run that the server's end
  cut short is not in the log.
- A title is made from the command's parameters when the edit is recorded, since
  the ids in them may name nothing later.

[log-file.ts](../src/project/log-file.ts) keeps the log in `history.db`, a
SQLite file in the project's state folder that only its user can read. It drops
what is over its limits when the server starts. Two dev servers on one project
write to one file, and each hears of the other's entries when it starts again.

[step-pictures.ts](../src/serve/step-pictures.ts) draws the page after a step.
The canvas asks once its edits rest, with the view it was worked in
([steps.ts](../shell/src/state/features/steps.ts)), because only the last step
can be drawn: the files have moved on from the others. A picture that another
step overtook is dropped. A guest's pictures are kept apart, as those of frames
are.

The history is part of the project's `session`, which only the middleware sets.

A file holds only lienzo's work when steps lead from its text in `HEAD`
([git.ts](../src/project/git.ts)) to its text now. Otherwise someone else
changed it, before lienzo did or after, and `change.commit` refuses it
([change.ts](../src/commands/change.ts)). A commit, a pull or a switch of
branches only moves where the steps must lead from, so the ledger does not hear
of them. The commit runs `git commit --only` on the listed files from the root,
which leaves the index's other staged files out and works in a folder of a
larger repository.

### Pictures of pages

A running page costs the memory and the work of a browser tab, so a large canvas
runs a few and shows pictures of the rest.

```text
shell: frames, view, selection ─> live.ts ─> which frames run
                                      │
       pictures.ts ── POST api/pictures (canvas id, views) ──> frame-pictures.ts
            ▲                                                    │        ▲
            │ api/events: picture-drawn (key, version)           │        │
            └────────────────────────────────────────────────────┘   changes.ts
       <img src="api/frame/<key>?<version>">                     files written
```

[live.ts](../shell/src/state/features/live.ts) picks the frames that run. A
frame in use always does: one that is selected, typed in or recorded, or that a
question waits for. Frames in view fill the other places. So `ask` in
[bridge.ts](../shell/src/state/frames/bridge.ts) works on any frame: it starts
the page and gets its answer once the page has drawn.

[frame-pictures.ts](../src/serve/frame-pictures.ts) owns the pictures. These
hold:

- A key names a view: a path, a size, a theme, a version, and who looks. A
  version names the bytes of its picture. So the browser keeps an address for
  good, and a new picture has a new address.
- A canvas posts the views near its window each time the window rests, so a
  hundred pages cost no more to open than the few in view.
- A canvas hears of the pictures of the views it last posted, by its id, on its
  own event stream. When the stream closes, its views are forgotten. With no
  canvas left, nothing is drawn or watched.
- A picture is due when the project's files differ from those it was drawn from,
  as [snapshot.ts](../src/project/snapshot.ts) names them. It keeps the paths
  its page asked for and the files its elements are written in. A page that uses
  a changed file is drawn first. When some page is known to use each changed
  file, the pages that do not use them keep their pictures. Any other file, such
  as one that only the server reads, may reach every page, so every page is
  drawn again. A page is missed when the server reads for it a file that only
  another page is known to use.
- A guest's pictures are drawn signed out and kept apart from the developer's,
  so no guest gets a page that only the developer can see.

The pictures are in `frames/` in the project's state folder. Deleting it loses
only the time to draw them again, and one that nobody asked for in 14 days goes
by itself.

The versions of an element are all in the source, marked by attributes, and all
in the DOM of every frame. So no framework needs a switch, a page the server
renders works too, and the source itself says that a choice is open. Each
frame's bridge moves the `hidden` attribute to show the version the shell names
([variations.ts](../src/bridge/variations.ts)). It does so inside the mutation
callback, before the browser paints, because a hot update puts back what the
source says.

A note keeps the place and the number of versions it asks for as fields, not as
words in its text, and [note.ts](../src/commands/note.ts) turns them into the
steps an agent follows. So every agent writes versions the same way, whether
`--agent` started it or a person did.

A note on an area keeps the box from the corner of the innermost element around
it, not from the page's. So the area moves with that element when the page above
it changes ([area.ts](../src/bridge/area.ts)).

A note keeps the id of each of its elements
([notes.ts](../src/project/notes.ts)), so an edit moves none of them.

A screenshot takes seconds and writes no source, so its command is marked
`beside` and runs outside the queue that holds the edits in order. The dev
server keeps Chrome open for a minute after a drawing
([chrome.ts](../src/media/chrome.ts)), because an agent looks, edits and looks
again. Each drawing gets a context of its own, so it shares no storage with the
one before. Loading the page is most of a drawing, and an agent's first one
holds up its prompt. So the shell posts to `api/expect` when a person goes to
write a note, and the server opens the page then, at the address the listening
agent uses. Only the picture for the prompt is drawn in it, and only while the
dev server has told it of no change: an agent that looks at its own work gets a
page loaded after it.

An agent often edits files itself, with no command to record the edit. So the
start and the end of its work each write a tree of the project's files
([snapshot.ts](../src/project/snapshot.ts)), and undoing the note restores the
files that differ between the two. The trees are in a git store in lienzo's
state folder, which borrows the objects of the project's repository and leaves
its index, refs and stash alone. The first tree of a project reads every file,
which takes seconds in one with videos, so the server writes one as soon as an
agent starts to listen. Later trees read only what changed. The two trees are
the note's turn ([turn.ts](../src/project/turn.ts)):

| A turn | Holds               | Becomes                                                                                                                                                          |
| ------ | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| runs   | the first tree      | ended when the runner says that the agent's run is over, or closed when the note is resolved.                                                                    |
| ended  | both, and the files | running when an agent takes the note again. The first tree then keeps only the files the agents changed and nobody has since, so undo takes back all their runs. |
| closed | both, and the files | a new turn when a reply opens the note and an agent takes it.                                                                                                    |

A run that ends with the dev server is never reported, so its turn still runs
when the note is next taken. An agent that a person runs reports no end either,
and its turn ends when it resolves the note.

The "Notes" tab or `lienzo dev --agent` starts an agent on each note
([attend.ts](../src/attend/attend.ts)). One agent runs at a time, in the `dev`
process ([runner.ts](../src/attend/runner.ts)), so it goes on when the project's
server restarts and ends when `dev` does. A Vite server runs in a child process,
and asks `dev` for the agents over its socket
([channel.ts](../src/serve/channel.ts)). The agent listens on the event stream
as a canvas does, takes the note, and runs the agent once with the note in the
prompt ([session.ts](../src/attend/session.ts)). It talks to every agent over
the Agent Client Protocol, so one rule answers what an agent may do
([permission.ts](../src/attend/permission.ts)). Claude and Codex speak it
through adapters, which lienzo installs in its cache
([adapter.ts](../src/attend/adapter.ts)). They are not dependencies, because
most projects start no agent. The thread holds what the next run needs, so no
agent stays open between notes. The prompt also holds the source around the
note's elements, the rules that style them and what is beside them, and the
project's tokens ([nearby.ts](../src/commands/nearby.ts)), which an agent would
otherwise spend its first calls on. A tool that waits for the next note would
work with any agent, but costs a turn each time it runs out, and pushing into a
session that is already open works with one agent only and cannot tell when it
is ignored.

The runner posts what the agent does to `api/working`, in lienzo's words
([doing.ts](../src/attend/doing.ts)), because an agent's own title for a call
can be a whole shell command. The server holds it in memory, sends it to every
canvas, and drops it when the runner's stream closes. `note.stop` opens the note
with the agent's word last: the runner stops an agent whose note is open, and
starts none until a person's message is last.

The runner also has the server draw the note's elements before and after the
work ([pictures.ts](../src/media/pictures.ts)). The prompt waits for the first
picture and carries it, so the agent sees the element and cannot change it
before it is drawn. The note names its pictures, and taking it again after it
was done drops them. A note that asks for versions keeps no pictures, since its
versions open in frames, and its prompt carries the page with the elements
outlined, as `note.screenshot` draws it. The images a person adds to a message
are files in the same folder ([images.ts](../src/media/images.ts)), and the
message holds their names. The prompt and the answer to `note.take` carry the
images themselves, since an agent may have no access to that folder.

A PDF or a text that a person adds goes the same way, but the agent gets a copy
on its own machine ([files.ts](../src/media/files.ts)), because a file can be
too long for a prompt and the canvas can be on another machine. Each copy has a
folder to itself. The runner opens those folders to the agent's session
([session.ts](../src/attend/session.ts)) and allows reads of those files and no
writes ([permission.ts](../src/attend/permission.ts)). The API serves such a
file as a PDF or as plain text, whatever its name says, so that a page someone
adds never runs on the canvas's origin.

An agent has no shell, so [note-copy.ts](../src/commands/note-copy.ts) puts an
image or a file of the thread in the project. It works where the notes are kept,
not on the agent's machine. The change holds its content as one character per
byte ([content.ts](../src/project/content.ts)), and the history its bytes, so
undo and redo give back the same file. A guest may not copy one: a config file
runs on the developer's machine once it is in the project.

Starting an agent turns a note into work on the developer's machine, so three
checks stand before it. The API starts and stops one only for the developer, not
for a guest or an agent, and takes the name of a known agent, never a command. A
share marks each request it relays ([exchange.ts](../src/share/exchange.ts)),
and a note whose last message is a guest's starts nothing. The API refuses a
request from another site's page ([middleware.ts](../src/serve/middleware.ts)),
which a browser would otherwise send to a dev server on localhost.

The canvas outlines what an agent works on
([agents.ts](../shell/src/state/features/agents.ts)). A taken note holds the
agent's name, and the event stream tells every canvas which elements an agent's
command edited. The name is the MCP client's own
([agent.ts](../src/client/agent.ts)). The HTTP endpoint keeps no session and so
never hears it, and reads the product in the user agent instead.

An edit to a CSS module class writes the stylesheet, not the template
([rule.ts](../src/commands/rule.ts)). [modules.ts](../src/source/modules.ts)
asks the language for the element's `{styles.card}` and the import of `styles`,
and names the stylesheet and the selector. [rules.ts](../src/source/rules.ts)
finds that rule and patches it. It reads the CSS through
[css.ts](../src/source/css.ts), as [tokens.ts](../src/source/tokens.ts) does.

The inspector finds the other rules that style an element in the page
([matched.ts](../src/bridge/matched.ts) in the page,
[matched.ts](../shell/src/state/link/matched.ts) in the shell). `matches` never
matches a pseudo-element, so for a `::before` or `::after` the element draws,
the page puts `:is(*)` in place of its name. Those rules travel apart from the
element's own, so no style field writes them. For each stylesheet with rules the
element matches, at the top level or inside an `@media` or `@supports` that
holds in the frame or an `@layer`, it sends the served text once, with the
offset each rule starts at, to `rule.find`. The CSSOM does not state that
offset, and a rule's index or selector cannot stand for it: a browser drops a
rule it cannot parse, and writes `:before` as `::before`. So
[places.ts](../src/bridge/places.ts) writes the offset into each rule of a copy,
has the browser parse the copy, and pairs its rules with the page's one to one.
[rules.ts](../src/source/rules.ts) follows the inline source map that the plugin
turns on with `css.devSourcemap` back to the project's `.css` file or component,
and names the rule that starts there. From then on the rule is addressed by file
and selector. Vite gives no usable map to a stylesheet that `index.html` links,
so [linked-styles.ts](../src/serve/linked-styles.ts) writes one. Astro gives
none to a component's style, so [astro-styles.ts](../src/serve/astro-styles.ts)
pairs the compiled rules with the written ones by order and writes it.

[blocks.ts](../src/source/blocks.ts) gives the rule code a file's CSS as blocks,
each with its offset in the file. A `.css` file is one block. A component's
blocks come from its language's `styles`, which Svelte, Vue and Astro define
with their own parsers. The rules of all blocks count together, and an offset in
a block plus the block's start is an offset in the file.

A style edit names a property, not a class
([style.ts](../src/commands/style.ts)). On a CSS module class, or a rule whose
selector [plain.ts](../src/commands/plain.ts) finds the source to meet, it
patches the rule as above, or adds an `@media` block for a breakpoint that
[breakpoints.ts](../src/source/breakpoints.ts) reads from the project's
stylesheets. With Tailwind, [design.ts](../src/project/design.ts) loads the
project's Tailwind from the stylesheet that imports `tailwindcss`, through
`@tailwindcss/node`, and keeps it until a stylesheet changes.
[style.ts](../src/source/style.ts) asks that design system for the class that
writes the property and canonicalizes it to the theme's name. Then the class
edit writes it as `class.set` does.

## Two notes at once

The runner starts a second note only when none of its elements are in a file of
the note under way, or once that note is resolved and its agent has only its
last words left. It does so only for an agent that asks before each write
(`asksToWrite` in [agents.ts](../src/attend/agents.ts)). While they run, the
server gives each file to one note at a time
([holds.ts](../src/project/holds.ts)). An agent asks for a file in two ways: its
own edit tool asks the runner, which posts to `api/hold`, and a lienzo command
claims the file just before it writes. The command knows its note by the
`x-lienzo-note` header, which the MCP server started with `--note` sends.

| A file is       | It becomes                                                                                                                                   |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| free            | held by the first note that writes it.                                                                                                       |
| held, note runs | free when the note is resolved. Another note that asks for it waits.                                                                         |
| held, run over  | free when the note is resolved, or held by the next note that writes it. The run is over when its agent stops or the runner's stream closes. |

The wait ends in a refusal after two minutes, when the holder itself waits for
the asking note, or when the asking note's run ends. A refused agent is told
which note has the file, and does the rest of its work first. A command waits
outside the queue of edits, which the holder needs to finish, and then runs
again from the start on what the holder left.

So the files a note changed are those that differ between its two trees, less
the files other notes hold and those a person edited. Resolving or undoing one
note also moves the first tree of each open note, so that the change is not
counted as that note's work ([turn.ts](../src/project/turn.ts)). The holds are
in the server's memory. They do not stop a person's edits on the canvas, or an
agent that a person runs.

## Languages

A template language is a `Language` ([language.ts](../src/source/language.ts)).
It names the file extensions it reads and reads a file into its elements: for
each, the offsets of its `<` and of the end of its name, whether the browser
draws it, its attributes with the spans of their values, whether it spreads
props, the span of its text when it holds only text, and the pieces of its text
otherwise. It also lists the file's default imports and the strings its scripts
name, where `text.set` finds text that comes from data.

Everything else is built from that reading, once for every language.
[stamp.ts](../src/source/stamp.ts) stamps the elements the browser draws.
`tagAt` finds the element whose `<` sits at a location, and
[tag.ts](../src/source/tag.ts) turns it into a `Tag`: its name, its text, its
class attribute and the CSS module member that attribute names. Each value comes
with the span an edit overwrites, or with the reason it has none.

`languageOf` picks the language by the file's extension and refuses a file no
language reads. The plugin stamps through it. The patches in
[patch.ts](../src/source/patch.ts) and [modules.ts](../src/source/modules.ts)
and the `element.get` command read through `tagAt`, so no command knows a
language's syntax. [structure.ts](../src/source/structure.ts) duplicates, moves
and removes whole elements from the same reading: each element's end and the
list of siblings it stands in. It takes a list of elements, so several change in
one edit, and [splice.ts](../src/source/splice.ts) makes the cuts and tells
where each element went. [keep.ts](../src/source/keep.ts) makes one version of
an element the only one. [insert.ts](../src/source/insert.ts) wraps an element
or adds an empty one from the same reading. It writes only the tags
`html-tag-names` lists that the page draws. A new element with a style gets it
the way its file styles the others, from [styled.ts](../src/commands/styled.ts).

A move to another parent has to keep the element's code working. Each element
names its region ([region.ts](../src/source/region.ts)): a stretch of markup
with no code between its elements. A loop, a condition, a slot or a callback
starts another region, and holds the names it binds or tests. A move inside one
region is always safe. A move across regions is refused when the element reads
one of the names it would leave or enter. The rule does not tell a bound name
from a tested one, so it refuses some moves that would work.

A drag needs both sides. When it starts, the server lists the places the code
can take (`element.places`). The page then picks the one for the pointer
([landing.ts](../src/bridge/landing.ts)), because only the page knows how its
boxes flow. A new element works the same way, with the places of every file on
the page (`element.openings`).

Two more answers are the page's for the same reason.
[sizing.ts](../src/bridge/sizing.ts) tells what decides the width and the height
of an element, and the styles that make each fixed, hug or fill under its
parent. [arranged.ts](../src/bridge/arranged.ts) reads how some elements lie and
describes the container that would lay them out so. The shell only writes what
they answer.

A component to insert is read from its source, like its props
([component.ts](../src/source/component.ts)), and
[place.ts](../src/commands/place.ts) writes its tag and its import in one edit.
The page stamps no node with the id of a component's tag, so the bridge finds
what the tag drew by the mark React keeps in its fibers. That is how the new
component is selected.

The components of a package are read the same way
([installed.ts](../src/commands/installed.ts)). The `exports` of its
`package.json` say which modules a project can import
([installed.ts](../src/project/installed.ts)), and
[offered.ts](../src/source/offered.ts) finds the components each one hands on.
Types say what a component takes even when its code is compiled, so they are
read first. What a package adds to every element, such as the entrance an
attribute plays, comes from its web-types file
([web-types.ts](../src/project/web-types.ts)). lienzo holds no list of any
package's own words.

Copied code can use names its new file does not have.
[scope.ts](../src/source/scope.ts) finds the names the code reads and what each
one means in the file it came from. [imports.ts](../src/commands/imports.ts)
writes the imports the new file lacks, and [paste.ts](../src/source/paste.ts)
sets the code at its new place.

A `.vue` or `.svelte` file is one component, and its scripts are read as one
module ([single.ts](../src/source/single.ts)). The mark on a Vue tag is a
`ref_key`, a prop Vue keeps on the component and never writes to the page. Vue
uses it only beside a `ref`, so a tag that has a `ref` carries no mark and gets
no outline. A Svelte tag needs no mark: while developing, Svelte 5 keeps on each
node the place of the tags that drew it.

There are four languages. [jsx/](../src/source/jsx/) reads `.jsx` and `.tsx` for
React and Solid. [svelte/](../src/source/svelte/) reads `.svelte` files with
Svelte's own parser. [vue/](../src/source/vue/) reads the template of `.vue`
files with Vue's compiler. [astro/](../src/source/astro/) reads `.astro` files
with Astro's Rust compiler, and the JSX reader walks the expressions inside
them. Astro does not draw `<script>`, `<style>` or `<slot>`, so they carry no
stamp. Svelte, Vue and Astro also name their `<style>` blocks.
[add-a-language.md](add-a-language.md) has the steps to add another.

A language whose files always write `class` names it as its `classAttribute`, as
Svelte, Vue and Astro do. JSX leaves it to the project, which picks `class` for
Solid and Vue and `className` otherwise.

## Elements that last

A line names an element until the next edit above it. So lienzo gives each
element of a file a key, and `file#key` is its id: what the page's stamps, the
selection, the notes and the undo history hold.

[identity.ts](../src/project/identity.ts) keeps the keys of each file's elements
for its last 50 texts, by the digest of the text. A text it has not seen takes
its keys from the text it saw last: [identity.ts](../src/source/identity.ts)
matches the elements of the two, first the equal ones and then the changed ones
by what is around and inside them. So an element keeps its key whoever changed
the file. A command also says which element it moved or copied, which two equal
siblings do not tell.

A text always has the same keys. Undo brings back the ids of the text it brings
back, and a bundler's cache of an old build is right when that text returns.

The keys of a new element are a digest of the text it first appeared in, so two
processes that read one change agree. They share the records under the state
folder ([shelf.ts](../src/project/shelf.ts)). Next's loader runs under Node and
reads them there.

An agent and a terminal read lines, since they read files. The canvas asks for
ids with its commands, and a command takes both. A build and a saved flow name
lines, because they are used where the records are not.

## Component props

A component draws no node of its own, and an attribute on its tag could reach
the page. So on a React project's dev server the stamp ends each component's tag
with a spread of one symbol, which holds the tag's id. React 19 and Preact keep
a symbol in a component's props and never write it to the page. React 18 copies
the props without it, so for a project on it
[react18.ts](../src/serve/react18.ts) wraps the JSX runtime and keeps each mark
in a page-wide `WeakMap`, by the props React made.

The image components of Next and Astro are the exception. They pass an attribute
they do not know on to the `<img>` they draw, so their tags also get `data-lz`,
and the `<img>` leads to the tag. [image-tag.ts](../src/source/image-tag.ts)
tells them by their import.

Under Next, only the modules the browser runs carry marks: React warns of a
symbol on props a server component hands to a client one. For a tag a server
component wrote, React keeps the stack of the call, and
[next.ts](../src/bridge/next.ts) asks the dev server's
`__nextjs_original-stack-frames` where that is in the source. That answer is a
location, which every command takes too. To outline what such a tag drew, the
bridge needs the other way round: it asks once where the tag's address and every
stack on the page are, keeps the stacks that match, and asks again only when
other tags draw the page.

[components.ts](../src/bridge/components.ts) reads the tags over the selected
node, the nearest first: from the React fibers
([react.ts](../src/bridge/react.ts)) or from the tree Preact keeps on the
element it drew into ([preact.ts](../src/bridge/preact.ts)).
[component.ts](../src/source/component.ts) reads the props the component takes
from its source, and [usage.ts](../src/source/jsx/usage.ts) reads and writes the
tag.

Solid keeps no component in the page, and its tags carry no mark. While
developing, its compiler passes each tag's place in the code to
`createComponent`. So for the project's own files
[solid.ts](../src/serve/solid.ts) wraps `@solidjs/web`, and keeps what each tag
returned until Solid disposes of it. [tags.ts](../src/serve/tags.ts) tells the
page which address each place is, as it does for Svelte. The bridge
([solid.ts](../src/bridge/solid.ts)) reads the nodes only when the canvas asks,
since a component can return a function whose nodes change.

React skips a memoized component whose props are equal, and does not compare
symbols, so such a component keeps the mark of an earlier text. The mark is an
id, so it still names the tag.

The gaps:

- A page that Solid draws only on the server tells of no component, and neither
  does Solid 1, whose compiler passes no place.
- React 18 with the classic JSX transform, or with another library's JSX
  runtime, copies the props without the mark, so the inspector shows no
  component there.

## Nuxt

For a script that is only `nuxt dev`, `dev` runs [nuxt.ts](../src/serve/nuxt.ts)
with the script's options. It loads the CLI of the project's own Nuxt and calls
its `runCommand("dev")` unforked, with one module added to the config's modules.
The CLI's `--extends` would replace the app's own layers instead. A Nuxt app in
a workspace runs from the workspace root, as its scripts run it.

The module, [uncached.ts](../src/serve/uncached.ts), removes the `cache`, `swr`
and `isr` route rules before Nitro starts. Nitro serves a cached route from a
cache that an edit does not invalidate, so the frame would keep the old page.

Nuxt Content and Nuxt Studio bring `nuxt-component-meta`, which keeps a file
with every component's props and reads a component again with TypeScript on each
edit, before Vite sends the update.
[component-meta.ts](../src/serve/component-meta.ts) removes that step, which can
take seconds. The file holds a hash of each component, so the next start reads
the ones that changed.

Nuxt creates two Vite servers and one of them never finishes `close()`, so the
preload exits two seconds after `dev` asks it to close.

The gaps:

- Nuxt runs under Bun. Server code that fails under Bun fails in `dev`.
- With `nuxt-component-meta`, a page that lists a component's props shows a prop
  you add only after `dev` starts again.
- A component in a layer outside the app's root is not stamped, because its file
  is outside the project.
- A page hydrates after it shows. An edit made before then leaves the frame with
  the old markup, because Vue keeps the server's markup on a mismatch. Reloading
  the frame shows the edit.

## Next

Next bundles with Turbopack or webpack, not Vite, and runs under Node. `dev`
runs the project's own Next CLI with `node`, with the options of a `next dev`
script, and with [hook.ts](../src/serve/next/hook.ts) loaded by `--import`. A
script with other commands around `next dev` runs whole, with the same hook and
the port in `PORT`. Every Node process of the script loads the hook, which
leaves the servers that are not Next's alone.

The hook gets in two ways, since a project may drop either. `NODE_OPTIONS` holds
it, and a script that sets its own `NODE_OPTIONS` loses that one. The first
`node` on the script's `PATH` is a small one that adds the hook
([node.ts](../src/serve/next/node.ts)), and Yarn puts its own before it. Next
keeps one value for each Node option when it forks its server, so a project's
own `--import` would push the hook out. The hook therefore takes itself out of
the options Next sees, and adds itself to each fork.

The hook changes Next in two places:

- It appends one line to Next's `server/config.js`, which replaces `loadConfig`
  with [config.ts](../src/serve/next/config.ts)'s wrapper. In the dev server's
  phase the wrapper returns a copy of the config with lienzo's loader,
  [loader.ts](../src/serve/next/loader.ts), first for `.jsx` and `.tsx` files
  outside `node_modules`, as a Turbopack rule and as a webpack rule. The
  project's own rules and `webpack` function stay. The loader stamps a file as
  the Vite plugin does. The shape and place of a Turbopack rule depend on Next's
  version, which the line passes: a list from 16, nested conditions before it,
  under `experimental.turbo` before 15.3. Next 14 gets the webpack rule alone:
  its trial Turbopack cannot run the loader, so the hook takes `--turbo` out of
  the command and says so.
- It patches the `emit` of `http.Server`, and of `https.Server` for
  `--experimental-https`. A request under `/__lienzo/` goes to a server inside
  `dev`'s own Bun process, which runs
  [middleware.ts](../src/serve/middleware.ts), before Next sees it. When Next's
  server listens, the hook posts its address to that server, which is how `dev`
  learns the site. The CLI and the MCP server post to that server directly,
  because they may not trust the certificate of a site on https.

Next's pages carry Fast Refresh, so the middleware reports no `client` for the
shell to add. A client component updates in place; a server component's page
refreshes. `dev` closes Next with SIGTERM, which `next dev` passes to its
server.

Turbopack runs a webpack loader in a Node process of its own. The loader and
what it imports run under Node, so they use no Bun API. Node strips no types
under `node_modules`, so `bun run build` bundles the hook, the wrapper and the
loader as JavaScript into `dist/next`, and `dev` always runs that bundle.

The gap: a script that Yarn runs and that sets its own `NODE_OPTIONS` drops both
ways in, and gets no canvas.

## The data

| Type       | Is                                                         | Defined in                                             |
| ---------- | ---------------------------------------------------------- | ------------------------------------------------------ |
| `Location` | `file:line:column` of an element's `<`.                    | [location.ts](../src/source/location.ts)               |
| `Address`  | A location, or an id: `file#key`.                          | [location.ts](../src/source/location.ts)               |
| `Identity` | The keys of each file's elements, for each recent text.    | [identity.ts](../src/project/identity.ts)              |
| `Language` | The extensions a language reads, and how it reads a file.  | [language.ts](../src/source/language.ts)               |
| `Element`  | One element: offsets of its name, attributes and text.     | [language.ts](../src/source/language.ts)               |
| `Tag`      | An element's name, text, classes and module member.        | [language.ts](../src/source/language.ts)               |
| `Patch`    | New file text, or a refusal with its reason.               | [patch.ts](../src/source/patch.ts)                     |
| `Token`    | One custom property of a stylesheet: name, value, offsets. | [tokens.ts](../src/source/tokens.ts)                   |
| `Command`  | A name, its help, its parameters and `run`.                | [command.ts](../src/commands/command.ts)               |
| `Result`   | What a command returns to any caller.                      | [protocol.ts](../src/protocol.ts)                      |
| `Project`  | Root, name, class attribute and whether it uses Tailwind.  | [project.ts](../src/project/project.ts)                |
| `Target`   | A node on the canvas: frame, id and index.                 | [selection.ts](../shell/src/state/frames/selection.ts) |

## Folders

```
src/
  cli.ts        the lienzo command
  protocol.ts   what the server and the shell both know
  source/       reads and rewrites source text. No files, no project.
    jsx/        the JSX language's reader
    svelte/     the Svelte language's reader
    vue/        the Vue language's reader
    astro/      the Astro language's reader
  commands/     one file per command group, and the registry
  project/      the project being edited, its config, files, history and git
  checkout/     clones a commit, installs it and lists what changed since. Jobs
                and hosted sessions both start here.
  sandbox/      the forward and the `sandbox` verb, for a container
  serve/        ways in: Vite plugin, HTTP middleware, dev server, MCP,
                and the preload for the process that serves the pages
    next/       the hook, config and loader that add lienzo to Next
shell/src/
  server.ts     where the middleware is: the one file that knows its address
  api.ts        calls to the middleware
  state/        signals: project, frames, stories, selection, layers, view, edits
  canvas/       the surface, a frame, the overlay boxes
  inspector/    the panel for the selected element
  layers/       the panel for the tree of a frame's page
  tokens/       the panel for the design tokens
  design/       the sheet of the project's tokens and components
  stories/      the panel for the args of the stories on the canvas
  flow/         the panel that records a flow and saves it as a frame
  notes/        the panel for the notes left for an agent
  changes/      the panel for the changes to commit
  history/      the panel for the steps, their names, and the return to one
  side/         the card whose tabs hold the panels above
  notice/       the status toast and the hand-off to an agent
  tools/        the tools under the canvas: add a frame, undo, zoom, keys
  parts/        Button, TextField, Hint, Field, ValueRow and LiteralRow
fixture/
  react/        a React app on Vite's server, which the tests edit
  solid/        a Solid app its own dev script renders on the server
  svelte/       a Svelte app on Vite's server
  vue/          a Vue app on Vite's server
  nuxt/         a Nuxt app on Nuxt's CLI
  next/         a Next app on Next's CLI, with a client component
  astro/        an Astro site its `astro dev` script serves
  storybook/    a React component with stories, on `storybook dev`
test/           one file per subject, and canvas.ts, which opens the canvas
                on a fixture
```

## The shell's layers

[layers.ts](../../../scripts/layers.ts) places every module. `state/` has a
folder for each layer from `lib` to `features`:

| Layer      | Holds                                                                     |
| ---------- | ------------------------------------------------------------------------- |
| `entry`    | The page layout. No state, no logic.                                      |
| `panels`   | One view each. They draw and call commands.                               |
| `parts`    | Look and input behavior. No project knowledge.                            |
| `whole`    | What reaches every feature: the actions, their keys and the event stream. |
| `features` | Pictures, notes, people, agents, steps.                                   |
| `gestures` | What a held pointer does.                                                 |
| `source`   | Reading and editing the selected element.                                 |
| `frames`   | The frames, the view and the selection.                                   |
| `link`     | Calls to the middleware, and what the project is.                         |
| `lib`      | Helpers that know nothing of the canvas.                                  |

A component reads signals from `state/` and never from another component.

A pointer does one thing at a time.
[gesture.ts](../shell/src/state/gestures/gesture.ts) holds the drag that goes
on, whichever kind it is. Until it ends, Escape drops it and every other key
waits.

One thing is selected at a time.
[selection.ts](../shell/src/state/frames/selection.ts) holds it as one value:
nothing, frames, elements, or an element that an edit outside the canvas took
away. An area or a place for something new belongs to the selected element.

State modules and what each owns:

| Module             | Owns                                                         |
| ------------------ | ------------------------------------------------------------ |
| `bridge.ts`        | The connection to each page's bridge.                        |
| `told.ts`          | How what a page tells is held: whole, one per frame.         |
| `boxes.ts`         | The hover and selection boxes of each frame.                 |
| `tracking.ts`      | Telling each page which element to mark, and following it.   |
| `hearing.ts`       | What pages say: replies, notices, keys and wheel turns.      |
| `source.ts`        | Whether frames are live pages or snapshots.                  |
| `tier.ts`          | Which frames are near the view, and when pages hold still.   |
| `live.ts`          | Which frames run their page.                                 |
| `awaited.ts`       | The frames whose page is wanted until it has drawn.          |
| `ready.ts`         | How far the page of a frame has come: loaded, then drawn.    |
| `pictures.ts`      | The picture of each frame, and asking the server for them.   |
| `selection.ts`     | The selected targets and the hovered one.                    |
| `places.ts`        | The line people read for an element, and dropping gone ones. |
| `pick.ts`          | Selecting what a page draws at a point of the canvas.        |
| `read.ts`          | What the source says of the selected element.                |
| `writing.ts`       | Where a style edit of the selected elements goes.            |
| `spacing.ts`       | The spacing, size and position of the selected element.      |
| `gesture.ts`       | The one drag that goes on, and dropping it.                  |
| `drag.ts`          | The values being dragged.                                    |
| `preview.ts`       | Styles the page shows until the edit that writes them.       |
| `edits.ts`         | Applying a command, and the undo history.                    |
| `steps.ts`         | The steps of the history, and the one a person looks at.     |
| `queue.ts`         | Running work one after another, in the order it was given.   |
| `wanted.ts`        | The value last set in a control, until a read holds it.      |
| `notes.ts`         | The notes, and the one the panel shows.                      |
| `panel.ts`         | Which tab of the side panel is open, and if panels show.     |
| `notice.ts`        | The status line.                                             |
| `actions.ts`       | What the canvas does when asked, with its name and keys.     |
| `keys.ts`          | Running the action of a key, and the keys held down.         |
| `palette.ts`       | Whether the list of commands is open.                        |
| `family.ts`        | Selecting the parent, a child or a sibling.                  |
| `frames.ts`        | The frames on the canvas.                                    |
| `variations.ts`    | The versions each page holds, and comparing them.            |
| `view.ts`          | Pan and zoom.                                                |
| `rulers.ts`        | Whether the rulers show, and where their marks stand.        |
| `guides.ts`        | Dragging, moving and removing guides, and where they stop.   |
| `canvas-guides.ts` | The guides that belong to the canvas and to no page.         |
| `scrolls.ts`       | How far the page of each frame is scrolled.                  |
| `hidden.ts`        | The elements hidden on the canvas.                           |
| `layers.ts`        | The tree of each page.                                       |
| `pages.ts`         | The pages a frame can open, and the one asked for.           |
| `recorder.ts`      | The steps of a recording.                                    |
| `stories.ts`       | The stories of the project.                                  |
| `project.ts`       | The project's name and settings.                             |

## The site

`apps/site` is four static pages, each with one job:

| Page          | Shows                                                   |
| ------------- | ------------------------------------------------------- |
| `index.html`  | What lienzo is, with a canvas to change.                |
| `canvas.html` | What an edit writes, one control for each kind of edit. |
| `agents.html` | An agent's run on a note, and versions of a page.       |
| `start.html`  | The commands that open lienzo on a project.             |

`src/shared/` holds the parts every page has, which Vite puts in place of an
`include` comment. `src/` holds a stylesheet for each part and `src/pages/` the
stylesheet and script of each page. The site has its own tokens. It shares the
fonts and the mark with the shell, and `apps/edge` serves both from
`public/assets/`. `src/app-pages.css` holds the motion of `@risinghq/ui` for the
pages the edge draws: the build emits it as `assets/app-pages.css`, a name that
does not change, and `document.tsx` links it. The edge names the site's paths in
[worker.ts](../../../apps/edge/src/worker.ts), so a new page is added there too.

### The playground

The canvases on the site are lienzo itself, running in the visitor's browser
with no server. `apps/site/playground` builds the shell, the commands and the
demo's sources into an iframe:

- The shell reaches its server only through [server.ts](../shell/src/server.ts).
  The playground's build puts `playground/server/server.ts` in its place, which
  runs the same commands on files it holds in memory.
- `playground/vite.ts` lists the other modules a browser cannot run, such as git
  and `node:fs`, and what stands in for each.
- A frame loads `playground/page.html`, which compiles the project's sources as
  they are now and draws the page. An edit draws it again.
- `playground/scenes.ts` names what a canvas opens with. An element of the site
  with `data-playground="<scene>"` gets that canvas shortly before it is
  scrolled to. A screen under 900 px wide gets the scene's pages without the
  canvas around them.
- `playground/api.ts` is what the site may ask of a canvas: run a command, read
  a file or the changed lines, put the project back.

The playground has no repository and no agent. A commit says so, and the run on
the agents page is a recorded one played back.

## Rules the code keeps

- Source is the only state. The shell holds no copy of a class list; it reads
  the file again after each edit.
- An edit changes one span. [patch.ts](../src/source/patch.ts) overwrites the
  attribute value or the text, and removes a class attribute whose list an edit
  empties. [tokens.ts](../src/source/tokens.ts) overwrites the value of a
  declaration. [rules.ts](../src/source/rules.ts) overwrites a value or inserts
  one declaration or one `@media` block.
  [structure.ts](../src/source/structure.ts) removes, copies or moves one
  element's span, or those of several, with its lines when it stands alone on
  them. A move also changes the indent of the lines it carries.
  [insert.ts](../src/source/insert.ts) writes a tag pair around one element's
  span, or one empty element at one offset. A wrap also indents the lines it
  encloses. Each leaves every other byte alone.
- A command that cannot name one span refuses with a reason. An element the
  source does not stamp has no source to edit.
- After each edit the shell reads the source again (the `revision`), so a panel
  never shows a class list the file does not hold. A rule's identity is its
  file, selector and condition, and the shell keys rules by property, so a read
  after an edit keeps the field being typed in. A CSS-module class rename
  rebuilds the tree.
- The canvas holds ids and never a line, so a change of a file moves nothing it
  holds. It asks `element.where` for the line that people read, and drops from
  the selection an element that is gone.
- A page that loads again forgets what it was told. The canvas keeps the hidden
  list and sends it again.
- Boxes are placed every animation frame, because the canvas pans and zooms
  without the pages knowing. The selection box keeps the frame and index it was
  anchored to while the tree changes.
- A frame's height is fixed, so a page with viewport-unit heights does not grow
  without end.
- A pointer on the canvas: the middle button pans from anywhere, and the primary
  button pans only from the background.
- A key is named by its chord, as `Ctrl+Shift+Z`
  ([chord.ts](../src/bridge/chord.ts)). The canvas tells each page the chords it
  acts on now, and the page keeps those from its own scripts and the browser.
- The clipboard needs a secure page. On an http address other than localhost,
  "Copy for an agent" shows the text to select by hand.
- A page on another origin carries its own bridge.
- The class scales in the inspector (padding, gap, text, radius) are Tailwind's
  only. The `args.set` value is JSON.
- Storybook's preview page draws one story alone. A project without Storybook
  has an empty story list.
- Sass rules and rules without a source map are left out of the inspector.
- A new action is a new command in the registry. The canvas, the CLI and the MCP
  server get it at once.
