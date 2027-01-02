// What the canvas and the dev server say to each other. scripts/layers.ts lists
// what else the canvas may import from the server's side.

import type { Flow } from "./step.ts";

export const BASE = "/__lienzo/";
export const API = `${BASE}api/`;

// Says what the canvas may do. The edge answers it on a hosted canvas, where a
// caller may be a viewer; a dev server answers that everyone edits.
export const ROLE = `${API}role`;

export const ATTRIBUTE = "data-lz";

// The symbol under which a React component's tag carries where it is, in the
// props React holds.
export const USAGE = "lienzo.usage";

// The symbol of the page-wide map that keeps the same by props, for a React
// that copies them without their symbols.
export const PROPS_USAGE = "lienzo.usage.props";

// The prop that carries the same for a Vue component's tag.
export const VUE_USAGE = "ref_key";

// The symbol of the page-wide record of the component tags of Svelte and Solid
// files: for each file, the address of each tag by its `line:column` in the
// stamped code.
export const TAGS = "lienzo.tags";

// The symbol of the page-wide record of what each component tag of a Solid
// project returned.
export const SOLID_DRAWN = "lienzo.solid.drawn";

// What the source writes on an element and on each version of it an agent
// offers: the name they share, and the version's own.
export const VARIATION = "data-lienzo-variation";
export const VERSION = "data-lienzo-version";
export const ORIGINAL = "original";

// The version that shows where none is chosen, of all in document order: the
// original, or the first one when they are versions of something new.
export const baseOf = (versions: string[]) =>
  versions.includes(ORIGINAL) ? ORIGINAL : versions[0];

// The version a frame shows in place of the original.
export type ShownVersion = { variation: string; version: string };

// The MCP endpoint of a dev server, for an agent that cannot run a process
// beside it.
export const MCP = `${BASE}mcp`;

// The commands that write to the project's git history. On a share, each asks
// the developer first, so no other command may hold one.
export const COMMITTING: ReadonlySet<string> = new Set(["change.commit", "change.propose"]);

// The request header that says who sends a command: "agent", or a person when
// absent. The edge sets it on requests it relays, from how the caller signed in.
export const ACTOR = "x-lienzo-actor";

// The header beside it that names the agent, URI-encoded.
export const AGENT = "x-lienzo-agent";

// The header beside them with the number of the note lienzo started the agent
// on, so that the files it writes are held for that note.
export const NOTE = "x-lienzo-note";

// The header a share puts on each request it relays, so that what a guest sends
// is told from what the developer does.
export const GUEST = "x-lienzo-guest";

// The header the edge puts on each request of a person: "@" and the GitHub login
// it verified, or BY_LINK for someone who only followed a link. A dev server
// that a browser reaches without the edge gets none.
export const WHO = "x-lienzo-who";
export const BY_LINK = "link";

// The event that tells a canvas which agents listen for notes, by name.
export const AGENTS_LISTENING = "agents-listening";

// The event that tells a canvas which elements an agent's command edited, by
// their ids.
export const AGENT_EDITED = "agent-edited";
export type AgentEdit = { agent: string; at: string[] };

// The event that tells a canvas what each agent is doing on the note it was
// started on. An agent that a person runs reports nothing.
export const AGENTS_WORKING = "agents-working";
export type AgentWork = { note: number; agent: string; doing: string };

// The event that tells a canvas every problem the dev server knows of.
export const PROBLEMS = "problems";

// Something that went wrong: in the project's server, in a page of it or in the
// canvas. `where` is the path of the page. `count` is how often it came, and
// `last` when.
export type Problem = {
  id: number;
  from: "server" | "page" | "canvas";
  text: string;
  where?: string;
  count: number;
  last: number;
};

// The route where a canvas says, in order, what it saw: a problem, that a frame
// loaded its page afresh, or how many ms passed until an edit showed. An open
// tab posts here by itself.
export const SEEN = `${API}seen`;
export type Seen =
  | { problem: Pick<Problem, "from" | "text" | "where"> & { frame?: string } }
  | { fresh: string }
  | { shown: number };

// One entry of the trace a dev server keeps of how lienzo itself does, numbered
// from 1. `name` is the command, or where the problem came from.
export type TraceEntry = {
  n: number;
  at: number;
  kind: "command" | "read" | "shown" | "problem" | "report";
  name: string;
  ms?: number;
  text?: string;
};

// The event that tells a canvas who else is at one, all of them, and the event
// that tells what one of them does now.
export const PEOPLE = "people";
export const PERSON = "person";

// The route where a canvas says what its person does. A viewer may post to it
// and to nothing else.
export const SAY = `${API}person`;

// An element of a page someone has open at a width. Each browser lays its
// frames out its own way, so a place on one canvas says nothing on another.
export type PersonOn = { path: string; width: number; ref: { at: string; index: number } };

// `pointer` is a point of the element, from 0 to 1 across its box and down it.
// `name` is the GitHub login of someone signed in, or else what they wrote, which
// is empty for someone who gave none.
export type Presence = {
  name: string;
  pointer: (PersonOn & { x: number; y: number }) | null;
  selected: PersonOn | null;
};

// `guest` marks someone who came by a link and did not sign in, so nobody
// verified their name.
export type Person = Presence & { id: number; guest?: true };

// The script a framed page runs to answer the canvas.
export const BRIDGE = `${BASE}bridge.js`;

// On the script's tag when the page carries it inline, or the canvas added it.
export const INLINE = "data-lienzo-bridge";

// On the script's tag when a server put it in the page, ahead of the page's own
// scripts. It takes the tag out, which the page's framework did not draw, and
// sets this property on the window, so the canvas does not add another.
export const EARLY = "data-lienzo-early";
export const HAS_BRIDGE = "__lienzoBridge";

// How a class edit reached the source: in the class list the source states, or
// in a string argument of a class helper such as `cn(...)`.
export type Rung = "literal" | "helper";

// `changed` lists the files a command wrote, relative to the project root.
export type Result =
  | { ok: true; changed: string[]; data?: unknown; rung?: Rung }
  | { ok: false; reason: string };

// What an edit that moves the selection returns, and its undo and redo: the
// address of the element to select, or null to clear the selection, and those
// of the elements to select with it.
export type Placed = { at: string | null; with?: string[] };

// What `element.get` returns. null marks a class list or text the source
// computes, which no command can set. `image` is set on an `<img>` and on a
// framework's component for one.
export type ElementData = {
  tag: string;
  classes: string | null;
  text: string | null;
  image?: boolean;
};

// What `text.get` returns. `text` is as a page shows it. `own` marks text the
// element itself holds; the rest comes from data or a prop. When several places
// state it, `text.set` takes one of them as `place`.
export type TextPiece = { text: string; places: TextPlace[]; own: boolean };

// `path` holds the names around the text in its file, outermost first. `likely`
// marks a place whose outermost name the element's file mentions.
export type TextPlace = { at: string; path: string[]; likely: boolean };
export type TextData = { pieces: TextPiece[] };

// What `element.places` returns: the addresses `element.move` takes as `to`,
// for `before` and `after`, and for `inside`.
export type PlacesData = { beside: string[]; inside: string[] };

// What `element.where` returns: the element's line, or null when it is gone.
export type WhereData = { place: string | null };

// One row of `token.list`. `file` is the stylesheet that declares the token.
// `theme`, as `.dark`, says when the value holds, and is absent for the value
// that holds without a theme.
export type TokenData = { name: string; value: string; file: string; theme?: string };

// The parts of the design system. `key` names one for `design.uses`, and `uses`
// counts the places that use it. A component of a package has `from`, the
// package, in place of `file`.
export type TokenPart = { key: string; name: string; value: string; file: string; uses: number };
export type ComponentPart = {
  key: string;
  name: string;
  file?: string;
  from?: string;
  uses: number;
};

// What `design.list` returns.
export type DesignData = { tokens: TokenPart[]; components: ComponentPart[] };

// One row of `design.uses`. `within` is the element's tag, the selector of the
// CSS rule there, or else the class or variable written there, and `at` the
// address of the element.
export type PartUse = { file: string; line: number; column: number; within: string; at?: string };

// What `rule.get` returns: the rule a CSS module class names. `file` is the
// stylesheet and `line` where the rule starts in it; `condition` is the at-rules
// around the rule, outermost first, as `@media (width < 40rem)`, or "" for none;
// the declarations keep their source order. `breakpoints` are the widths
// `rule.set` can write the rule from, narrowest first.
export type RuleData = {
  file: string;
  line: number;
  selector: string;
  condition: string;
  declarations: { property: string; value: string }[];
  breakpoints: Breakpoint[];
};

// One property an element's style sets. `variant` is the Tailwind variant it
// holds under, such as `md` or `md:hover`, or "" for every screen; `class` is
// the utility that sets it.
export type StyleDeclaration = {
  property: string;
  value: string;
  variant: string;
  class?: string;
};

// A breakpoint: the frame width, in px, where it starts to hold, and the name
// of the theme's variant for it, or "" when no theme names it.
export type Breakpoint = { name: string; width: number };

// What `style.get` returns. Tailwind utilities set the style of an element
// with a class list the source states, and a CSS rule sets it otherwise: the one
// its CSS module class names, or the strongest one `by` a selector the source
// meets, which the page may know better.
// `utilities` holds each class Tailwind writes CSS for, a class before the ones
// that override it. One that only sets Tailwind's own variables, as
// `from-sky-500` does, has no declaration.
export type StyleData =
  | {
      source: "tailwind";
      utilities: string[];
      declarations: StyleDeclaration[];
      breakpoints: Breakpoint[];
    }
  | {
      source: "rule";
      by: "module" | "selector";
      file: string;
      line: number;
      selector: string;
      declarations: StyleDeclaration[];
      breakpoints: Breakpoint[];
    };

// What the dev server asks the open canvas, on its event stream. The canvas
// posts its answer, a Result, with the id. `about` is the variation's name, or
// the id of the frame to open the states of or to review.
export type Question = {
  id: string;
  name: "selection" | "frames" | "variation" | "states" | "review";
  about?: string;
};

// The event the dev server sends a canvas when a file a command read changes.
export const FILES_CHANGED = "files";

// What `selection.get` returns: the selected node, by its frame and its
// element's location, and how many nodes that element draws in the frame.
export type SelectionData = { frame: string; at: string; index: number; count: number };

// The theme a frame shows its page in. `scheme` is what the page reads as the
// system's. The rest is what the project's stylesheets look for on the root: an
// attribute's value, or null to take it off, and whether each class is on.
export type PageTheme = {
  name: string;
  scheme?: "light" | "dark";
  attributes: Record<string, string | null>;
  classes: Record<string, boolean>;
};

// The state a page's data is held in. `of` names the requests it applies to, as
// `GET /api/orders`, without their queries. The rest are answered as always.
export const DATA_KINDS = ["loading", "empty", "error"] as const;
export type DataKind = (typeof DATA_KINDS)[number];
export type DataState = { as: DataKind; of: string[] };

// The requests of a page to hold in a state, and whether any brought a list,
// which is what a page can show empty.
export type PageRequests = { of: string[]; hasLists: boolean };

// How far a page got in the flow it plays. `done` counts the steps it took.
// `isOver` is set after the last one, and when a step finds no element.
export type WindowPlay = Pick<Flow, "path" | "steps"> & { done: number; isOver: boolean };

// The state a page is opened in. `run` tells one opening from the next.
export type WindowState = { data?: DataState; play?: WindowPlay; run?: string };

// The window of a page in a state is named this and the state's JSON.
export const STATE_NAME = "lienzo:";

export const nameOfState = (state: WindowState) => `${STATE_NAME}${JSON.stringify(state)}`;

export function stateNamed(name: string): WindowState | null {
  if (!name.startsWith(STATE_NAME)) return null;

  try {
    return JSON.parse(name.slice(STATE_NAME.length)) as WindowState;
  } catch {
    return null;
  }
}

// The name for the window of a page that shows a view, empty for a page as it is.
export function windowName({ data, flow }: Pick<PageView, "data" | "flow">): string {
  if (!data && !flow) return "";

  const play = flow && { path: flow.path, steps: flow.steps, done: 0, isOver: false };

  return nameOfState({ data, play });
}

// What a page marks in its performance timeline each time a request is failed.
export const FAILED_MARK = "lienzo:failed";

// One row of `frame.list`: a page of the site, drawn at a device size, in px.
// `url` is the page on the origin the canvas serves it from.
export type FrameData = {
  id: string;
  path: string;
  url: string;
  width: number;
  height: number;
  shows?: ShownVersion;
  theme?: PageTheme;
  data?: DataState;
  flow?: Flow;
};

// What a frame shows, apart from which frame it is. Two frames with one view
// have one picture.
export type PageView = Pick<
  FrameData,
  "path" | "width" | "height" | "shows" | "theme" | "data" | "flow"
>;

// One row of `flow.list`: a saved flow, and the size it was saved at.
export type FlowData = Flow & { width: number; height: number };

// One row of what `frame.states` returns: a frame that shows the page in
// another state, and what that state is.
export type StateFrame = { frame: string; state: string };

// The views a canvas shows, the ones to draw first ahead. `canvas` is the id it
// opened its event stream with, and `storage` what the site's pages keep in the
// person's browser, so that a page is drawn as that person sees it.
export type WantedPictures = {
  canvas: string;
  views: PageView[];
  storage: Record<string, string>;
};

// The view to draw for the last step of the history, with `storage` as above.
export type WantedStepPicture = Omit<WantedPictures, "canvas" | "views"> & { view: PageView };

// The picture of a view, served at `frame/<key>`. `version` changes when the
// picture does, and is null while there is none.
export type FramePicture = { key: string; version: string | null };

// The event that tells a canvas that one of its views was drawn, with its
// `FramePicture`, or that the page did not load when `version` is null.
export const PICTURE_DRAWN = "picture-drawn";

// The event that tells a canvas that this machine draws no pictures.
export const PICTURES_REFUSED = "pictures-refused";

// One row of what `variation.open` returns: a version, and the id of the frame
// that shows it.
export type VersionData = { version: string; frame: string };

// One row of `page.list`: a page the project's router serves and the file that
// holds it. A part of `path` in brackets is a parameter.
export type PageData = { path: string; file: string };

// One row of `story.list`: a story in the project's Storybook index. `file`
// holds its stories file, relative to the project root, and `export` the
// named export that declares it.
export type StoryData = { id: string; title: string; name: string; file: string; export: string };

// One row of `args.get`: an arg a story states in its own `args`. `value` is
// null when the source computes it, so `args.set` refuses it.
export type ArgData = { name: string; value: string | number | boolean | null };

// A prop of a component where it is used. `kind` is what the prop takes, or the
// list of the values it takes; null for one lienzo cannot write. `fallback` is
// what the component's source uses when the tag leaves the prop out.
export type PropData = {
  name: string;
  kind: "string" | "number" | "boolean" | (string | number | boolean)[] | null;
  state: "stated" | "computed" | "absent";
  value: string | number | boolean | null;
  fallback: string | number | boolean | null;
};

// What `component.get` returns. `at` is the address of the tag, and `file`
// declares the component, or is null when it comes from outside the project.
export type ComponentData = { at: string; name: string; file: string | null; props: PropData[] };

// What `element.code` returns: an element's code, and the file it is from.
export type CodeData = { code: string; from: string };

// One row of `component.list`: a component `element.insert` can place, the file
// that exports it, and the required props that keep it from being placed.
export type InsertableData = { name: string; file: string; missing: string[] };

// An image file of the project.
export type ProjectImage = { file: string; bytes: number };

// What `image.list` returns. `folder` is where a new image goes.
export type ImagesData = { images: ProjectImage[]; folder: string };

// What `image.get` returns: the image of the project an `<img>` shows, and why
// `image.set` cannot change it when it cannot. `alt` is null when the source
// states no text for it.
export type ImageData = { file: string | null; alt: string | null; fixed?: string };

// One row of `component.installed`: a component of an installed package. `from`
// is the module to import it from, `family` the kind of file that can draw it,
// and `absent` the packages it needs that are not installed.
export type InstalledData = {
  name: string;
  package: string;
  from: string;
  family: string;
  missing: string[];
  absent: string[];
};

// One row of `prop.list`: an attribute that an installed package gives a meaning
// on any element, such as an entrance it plays.
export type AddedPropData = PropData & { package: string; does: string };

// One row of `change.list`: a file lienzo wrote that differs from the last
// commit, and its diff. `foreign` says why the file holds changes lienzo did
// not make, which `change.commit` leaves to a person.
export type ChangeData = { file: string; diff: string; foreign: string | null };

// One row of `history.list`: a step that changed files, what it was, and
// whether undo took it back. `picture` is the view that was drawn after it, whose
// picture is served at `step/<id>`.
export type StepData = {
  id: number;
  time: number;
  by: "human" | "agent";
  agent?: string;
  title: string;

  // What a person called the point after it.
  name?: string;
  files: string[];
  undone: boolean;
  picture?: PageView;
};

// A diff of each file, or null for one that is not text or too different to
// compare.
export type FileChanges = { file: string; diff: string | null }[];

// What `history.show` returns: the step, and what it did.
export type StepChanges = StepData & { changes: FileChanges };

// What `history.compare` returns: what changed after a step.
export type SinceChanges = { changes: FileChanges };

// The event that says the history has a new step, or a step a new picture.
export const HISTORY_CHANGED = "history";

// What `change.commit` returns: the new commit and the files it took.
export type CommitData = { commit: string; files: string[] };

// What `change.propose` returns: the branch it pushed, the commit it made, or
// null when lienzo had nothing new, and the pull request, which `opened` says
// it opened rather than found open.
export type ProposeData = {
  branch: string;
  commit: string | null;
  files: string[];
  pull: string;
  opened: boolean;
};

// An element a note is on: its location in the source now, and which of the
// nodes it draws. `lost` when an edit removed or rewrote its tag, and then `at`
// is the last place it was.
export type NoteElement = { at: string; index: number; lost?: true };

// Where something new goes, as `element.insert` has it.
export type NotePlace = "before" | "after" | "inside";

// A box that a person drew on a page, in px from the top left corner of the
// element that holds it, so that it moves along with the element.
export type NoteArea = { x: number; y: number; width: number; height: number };

// The page a note's elements were seen on, and its size in px.
export type NotePage = { path: string; width: number; height: number };

// `guest` marks a message that came through a share. `from` is the GitHub login of
// the person who wrote it, when they signed in. `images` are file names
// under `api/picture/`, as `api/image` answered them, and `files` are names under
// `api/file/`, as `api/file` answered them.
export type NoteMessage = {
  by: "human" | "agent";
  text: string;
  time: number;
  guest?: true;
  from?: string;
  images?: string[];
  files?: string[];
};

// The most images and files one message takes, together.
export const MOST_ATTACHED = 6;

// Whether what a message holds is a file, by its name, and not an image.
export const isFile = (name: string): boolean => name.startsWith("file-");

// What the person called a file, from the name lienzo keeps it by, which is
// `file-`, a digest of 32 letters and this.
export const calledOf = (file: string): string => file.slice("file-".length + 32 + 1);

// One row of `note.list`. An open note waits for an agent, and a taken one has
// an agent at work, which `agent` names. The first message of the thread is the
// note's own text.
// `place` marks a note about something new there, and not about the element
// itself. `versions` is how many to write for a person to choose from.
// `area` marks a note about a part of the page: the first element holds the
// area, and the others are what it covers.
// `changed` is what the source files went through between the last `note.take`
// and `note.resolve`, or null when no file did.
export type NoteData = {
  id: number;
  state: "open" | "taken" | "resolved";
  elements: NoteElement[];
  place?: NotePlace;
  versions?: number;
  area?: NoteArea;
  page: NotePage | null;
  agent: string | null;
  thread: NoteMessage[];
  changed: { files: string[]; undone: boolean } | null;
  pictures: NotePictures | null;
};

// The elements a note shows on, of those the source still has. What an area
// covers is only for the agent to read.
export const shownOn = ({ elements, area }: Pick<NoteData, "elements" | "area">) =>
  (area ? elements.slice(0, 1) : elements).filter(({ lost }) => !lost);

// How a note's elements looked before an agent that lienzo started worked on
// them and after, each as a file name under `api/picture/`.
export type NotePictures = { before: string; after: string };

// Whether a note may start an agent on the developer's machine. A guest's words
// do not, until the developer answers them.
export function waitsForAgent({ state, thread }: NoteData): boolean {
  const last = thread.at(-1);

  return state === "open" && last?.by === "human" && !last.guest;
}

// What `note.undo` and `note.redo` return. `left` names the files that changed
// since and stay as they are.
export type FlippedData = { note: NoteData; left: string[] };

// What `note.take` returns: the note, and what the source says of each of its
// elements it can find. null marks what no command can read. `how` says how to
// write what the note's place and versions ask for.
export type TakenData = NoteData & {
  how: string | null;
  details: { at: string; element: ElementData | null; style: StyleData | null }[];
  nearby: Nearby;
};

// Lines of a file as they are, from `line` on. `condition` is the at-rules
// around a rule.
export type Excerpt = { file: string; line: number; condition?: string; text: string };

// What an agent looks up before it changes an element: the source around it,
// the rules that style it and what is beside it, where else its own classes are
// used, as `file:line: text`, and the value of each token, those the rules read
// first. Each part is cut to what fits in a prompt.
export type Nearby = {
  source: Excerpt[];
  rules: Excerpt[];
  uses: string[];
  tokens: Record<string, string>;
};

// `client` is the script that reloads a page when its source changes, which
// the canvas adds to a page that lacks it, as Vite's client under the dev
// server's base. It is null for a framework whose pages always carry theirs.
export type ProjectInfo = {
  name: string;
  classAttribute: "className" | "class";
  tailwind: boolean;
  client: string | null;
};
