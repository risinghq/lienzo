# Canvas

```sh
bun src/cli.ts dev --root ../your-project --port 5173
```

```
site    http://localhost:5173/
canvas  http://localhost:5173/__lienzo/
```

Open the canvas address. Without `--port`, Vite picks the port.

## Frames

A frame is one page of the project at one width. The canvas starts with `/` at
390 and 1280 px. To add one, press + in the bottom bar, type a path and pick a
screen. The × above a frame removes it. The browser remembers each frame's size
and place, including an empty canvas. Saved frames without a place start in a
row.

Select a frame by its name above the page. Shift-click adds or removes one. Drag
a box over empty canvas to select the frames inside it; Shift toggles those
frames. Selecting frames clears the element selection, and selecting an element
clears the frames.

Drag a selected name to move every selected frame. Edges and centres snap to
other frames, and gaps snap to the gap between neighbouring frames. Guide lines
show the alignment. Hold Ctrl or ⌘ to turn snapping off, or Shift to keep one
axis. Escape cancels the drag, including while those keys are held.

New frames open in the nearest free place to the right of their origin, and so
do copies and themes. [Versions](#versions) stand right beside it: the frames in
the way move over and return once the versions close. A frame that grows into
its neighbours moves them too. "Tidy frames" in the command list arranges the
selected frames, or all frames when none are selected, in one row per page path,
from narrow to wide. "Save a picture of the frame (PNG)" downloads the selected
frame's page at its width and height. Select one frame to use it.

The card on the right shows what the selected frames share: a screen to size
them for, their width and height, and their theme. It shows the place of one
frame too. A change there reaches every selected frame and is one step of the
history. A field without a value says "Mixed".

A page scrolls inside its frame. To change the size of a frame, type over the
width or the height above it, or drag its right edge, its bottom edge or the
corner. A field takes a sum too, as `390*2`.

A frame follows the system's light or dark scheme. The menu above it shows its
page in another theme: light, dark, or one that a stylesheet of the project
gives token values, as `density compact`. "Open in dark" opens the same page in
dark beside it. The page reads the theme as the system's scheme, and its root
gets the class or attribute the stylesheets look for, such as `.dark`. Nothing
is written to the source, and a theme the page chose itself comes back when the
menu returns to "system theme".

On a canvas of more than eight frames, up to eight run their page and the others
show a picture of it. The ones that run are those you work in, then those in
view nearest the middle. Click a picture, or rest the pointer on it, and its
page starts.

Only the pages in view, or less than half a window away from it, are drawn. The
others are drawn when you move to them, and keep their picture from then on.
When a file changes, the pages near the view that use it are drawn again. If no
page is known to use the file, every page near the view is, once the project has
been quiet for five seconds. A picture older than an hour is drawn again when it
next comes near.

- A page that stops loses what only it held: how far it was scrolled, an open
  menu, text typed in a form.
- A picture shows the top of the page. It is drawn with your cookies and the
  site's local storage, so a page behind a sign-in shows as you see it. A
  picture drawn before you signed in stays until a file changes.
- A change in a package outside the project's folder draws no picture again.
- Without a Chrome on the machine that runs the dev server, every frame runs its
  page.

A frame more than half a screen outside the canvas is hidden: the browser stops
painting it and recalculating its styles until it comes near.

Below 25% zoom the pages hold still. Each keeps its picture, its endless
animations and looping videos pause, and its scripts get one animation frame a
second. What ends by itself, such as an entrance, still ends. A page that has
just loaded gets three seconds to settle first. Everything plays again above
25%, except an animation you paused yourself.

- An element that has `will-change: transform` in the page's own CSS can look
  soft after you zoom in, until you pass 25%.
- A page that neither Vite nor Next serves gets the bridge after its own
  scripts, so a library that kept `requestAnimationFrame` as it loaded is not
  held.

The canvas does not read a frame's DOM. A script in the page, the bridge,
answers its questions and reports hover, clicks, keys and wheel by
`postMessage`, so a frame can be served from another origin.

### Every state of a page

"Open every state" in the card of a selected frame opens the page's other states
around it, in one step of the history. The frame's own row gets the page while
its data loads, with no data, and after its requests fail. Each [flow](#flows)
saved for the page gets a frame there, at the size it was saved at, and a story
gets up to six sibling stories. The row below gets the page in the other theme
and at the other screen sizes. A state that is open already is not opened again.

They are the running page, so an edit in one changes the source and shows in all
of them. "Data" in the card puts any frame in a state, or back "as it is".

The state applies to the requests the page made with `fetch` or
`XMLHttpRequest`. When some brought lists, only those are held, so the page
keeps its session and its settings:

- Loading: the request is never answered.
- Empty: the project's server answers, and every list in the JSON is emptied and
  every count of one set to zero.
- Error: the request gets a 500 without reaching the server. A library that
  tries again first, as TanStack Query does for about seven seconds, shows its
  loading state until it gives up.

A state changes nothing in the project, but these have none to open:

- Data that the server puts in the page before it is sent.
- Requests from a service worker, a WebSocket or an event stream.
- Pages that neither Vite nor Next serves, whose requests leave before the
  canvas can hold them.

### Rulers and guides

Shift R shows a ruler along the top and the left of the canvas. The marks
measure the canvas, and the selected element or frame is shown as a band on
both. Drag out of a ruler to make a guide: out of the top one for a horizontal
guide, out of the left one for a vertical guide.

- Dropped on a page, the guide belongs to that page. It is measured from the
  page's top left corner, scrolls with it and goes when its frame does.
- Dropped anywhere else, it belongs to the canvas, and frames you move stop at
  it.

A guide stops at the edges and the middle of the selected element and of the
frame. Ctrl turns that off. Drag a guide back onto its ruler to remove it, or
focus it: arrows move it by 1 px, with Shift by 10, and Delete removes it. The
right button on the canvas also adds guides and removes all of them. Each change
is one step of undo.

- Guides are kept in your browser, as the frames are. Another person does not
  see them.
- Guides show, and frames stop at them, only while the rulers show.
- Elements you drag inside a page do not stop at guides.

### Other people at the canvas

When someone else opens the same canvas, you see where they point and what they
have selected, each in their own colour with their name. Their faces stand at
the top of the left panel. Press them to:

- See your name, or write it. Signed in, your name is your GitHub login. On your
  own machine it starts as git's `user.name`.
- Sign in with GitHub, when you came by a link. Until then the others see the
  name you wrote with "(guest)" after it, or "Guest 2". While you are alone,
  "Sign in" stands where the faces would.
- Go to a person: the canvas moves to what they point at, and opens the page
  first when it is not on yours. Ctrl K has the same as "Go to" and their name.

Each person has their own frames, zoom and selection. A pointer is told as a
place in an element, so it is on the same button at another zoom or in a frame
of another width. A person with a viewer link is shown too.

- A pointer shows only in a frame whose page runs, not over its picture.
- Two tabs of yours are two people.
- A name marked "(guest)" is only what someone wrote. For everyone else who
  comes through a link or a session, the name is a GitHub login that lienzo
  checked.
- An agent that asks for the selection is refused while two people have the
  canvas open, since it cannot know whose is meant.

Nothing is sent while you are alone.

## Finding a page or a layer

"Add frame" lists the pages of the project. They come from the files of its
router ([`page.list`](commands.md)), the frames on the canvas and the links on
their pages. A Vite project declares its routes in code, so its list holds only
the last two. Type part of a name to find a page, or type any address that
starts with `/`. Enter opens it at 1280 px, and a screen button at that screen's
width. A page with a parameter, as `/house/[id]`, asks for its value first. The
field then holds a real address, such as `/house/7`, when a page on the canvas
or one the server renders links to it, with the value selected to type over.

In a project whose dev server runs Storybook, the list holds its stories
instead. A story's frame is its own page, which draws it alone through the
project's `.storybook/preview`. The default frames on `/` show Storybook's
manager, which lienzo does not stamp.

Ctrl K finds the same pages, the frames, every command and, once a word is
typed, the layers of every page on the canvas. Choosing a layer selects it,
scrolls its page to it and zooms to it.

## Pointer and keys

| Input                         | Does                                                                                                          |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Click in a frame              | Selects the element. The page hears only the clicks its scripts make.                                         |
| Double click a text           | Opens it to be [typed over](#text-in-the-page).                                                               |
| Drag in a frame               | Selects [every element the area touches](#several-elements).                                                  |
| Drag a selected element       | Moves the selected elements, as the label does.                                                               |
| Alt and drag                  | Moves a copy and leaves the element where it is.                                                              |
| Right button                  | Selects the element and opens its [menu](#the-right-button); on a frame's bar, its frame menu.                |
| Wheel in a frame              | Scrolls the page.                                                                                             |
| Wheel on the background       | Pans the canvas.                                                                                              |
| Ctrl or ⌘ and wheel, or pinch | Zooms at the pointer.                                                                                         |
| Drag the background           | Selects frames inside the box. Shift adds or removes them.                                                    |
| Drag a frame name             | Moves the selected frames. Ctrl disables snapping; Shift keeps one axis.                                      |
| Drag with the middle button   | Pans from anywhere, over a frame too.                                                                         |
| Space and drag                | Pans, over a frame too.                                                                                       |
| A                             | Starts drawing an area to leave a [note](#notes) on. Escape stops it.                                         |
| Enter                         | Enters a selected frame's root element, or the selected element's first child. With no child, opens its text. |
| Shift Enter                   | Selects the parent.                                                                                           |
| Tab, Shift Tab                | Selects the next sibling, or the previous one.                                                                |
| Escape                        | Clears the selection.                                                                                         |
| Ctrl K                        | Finds a command, [a page or a layer](#finding-a-page-or-a-layer).                                             |
| Shift 1, Shift 2, Shift 0     | Zooms to every frame, to the selection, to 100%.                                                              |
| Ctrl +, Ctrl -                | Zooms in, out.                                                                                                |
| Ctrl \                        | Hides the panels, or brings them back.                                                                        |
| Shift R                       | Shows or hides the [rulers and guides](#rulers-and-guides).                                                   |
| Ctrl Z, Ctrl Shift Z          | Undo, redo.                                                                                                   |
| Shift and click               | Adds the element to the selection, or takes it out.                                                           |
| Ctrl D                        | Duplicates selected frames or elements and selects the copies.                                                |
| Shift A                       | Wraps the selected elements in a [layout](#a-layout-around-elements).                                         |
| Arrows, Shift and arrows      | Moves selected frames by 1 or 10 canvas units.                                                                |
| Ctrl C, Ctrl X                | Copies the selected elements, or cuts them.                                                                   |
| Ctrl V, Ctrl Shift V          | Pastes after the selected element, or inside it.                                                              |
| Ctrl Alt C, Ctrl Alt V        | Copies the [style](#copy-and-paste) of the element, or pastes it.                                             |
| Delete, Backspace             | Removes the selected frames or elements.                                                                      |
| Alt ↑, Alt ↓                  | Moves the selected elements before their previous sibling, or after their next.                               |
| Hold Alt and point            | Measures from the selected element to the one under the pointer.                                              |

The keys work with the focus in a page too, and the page does not hear them. In
a panel, Tab, Enter, Space and the arrows belong to the control that has the
focus. A text field keeps the keys that edit its text, and the Ctrl keys of the
view and the panels, as Ctrl K, work from it. While a flow records, the keys
pressed in its page are a visitor's.

The Keys button of the bottom bar lists them all.

A click or a pointer on a card whose link covers it with a `::before` or
`::after` means the element drawn under that link. The link itself is picked on
its own words.

The percentage in the bottom bar fits every frame in the window.

Around the selected element the canvas shades its margin in orange and its
padding in green, from the values the browser computes. In a flex or grid
container it shades the gaps between the items in pink. A band shows its value
in pixels when it is large enough to hold the number at the current zoom.

Each side has a handle, and so do the row gap and the column gap. Two more, near
the bottom right corner, set the width and the height; inline text has neither,
because those properties do nothing there. Drag a handle to change its value:
the page shows it as you drag, and releasing writes it once, where the style
panel would write it. The value moves in steps of 4 px. Near a value that lines
the element up with a sibling or its parent, or that leaves equal space on both
sides of it, the drag snaps to that value and red lines show what lines up. Hold
Ctrl or ⌘ for steps of 1 px and no snapping. Escape cancels. A click on a handle
selects what is under it. A box too small for the handles shows them when you
zoom in.

To put elements somewhere else in the code, select them and drag one, or drag
the label. The outermost element of a page has only the label. A red line shows
where it goes: beside the element nearest to the pointer, or inside an empty
one, which gets a red outline. Near the edge of an element the line goes beside
it, and further in, beside what it holds. The line shows only places the code
can take: in the same source file, and not out of a loop or a condition an
element uses. Several elements land side by side, in the order they have in the
code. Where there is none the pointer says so, and letting go changes nothing.
Escape cancels.

Hold Alt to leave the elements where they are and put copies there. What counts
is whether Alt is down when you let go, and the copies end up selected.

An absolutely positioned element moves freely instead, and its label shows a
move icon. The drag snaps and cancels as the handles do, and releasing writes
both axes as one undo step. Each axis changes the side that already places the
element, so one held by `right` stays held by `right`. An axis with both sides
set and no size of its own does not move, because it would stretch. With Alt a
copy goes to the new place. When a stylesheet rule places the element, the copy
would share the rule and both would move, so the canvas says so and copies
nothing. Several selected elements move in the code, whatever places them.

Hold Alt and point at another element of the same frame to see how far it is
from the selected one, in the page's pixels. Red lines show the space between
two elements that are apart. When one lies inside the other, or they overlap,
the lines go from each edge to the other's same edge.

### The right button

On an element, in the page or in the layers, the right button selects it and
opens the actions the canvas has for it, each with its key. An action that
cannot run now is dimmed. When several elements stay selected, the menu acts on
all of them: press on one of them to keep them.

The end of the menu lists up to eight elements that lie over each other at the
pointer, the top one first. Point at a line to see its element outlined, and
click the line to select it. That reaches an element another one covers.

On the empty canvas the menu has undo, zoom, the panels, the rulers and guides,
and the list of commands.

### Text in the page

Double click a text to type over it where it stands, in its own font and width.
Enter, or a click anywhere else, writes it. Escape brings the old words back,
and so does leaving it empty. In an element with several texts, the one under
the pointer opens.

The words go where the source states them: in the element, in the strings of an
expression, or in the data or prop they come from, as in the
[inspector](#inspector). When several places hold the same words, or none does,
the canvas says so and the page keeps its text.

### Several elements

Shift-click selects several elements of one frame, in the page or in the layers.
In another frame it starts a new selection.

A drag in a page does the same by area. It selects the elements the area
touches, among the children of the element the area lies in, and outlines them
as you drag. With Shift held as the drag starts, they are added to the
selection. Escape cancels the drag and keeps the earlier selection. A drag that
starts on a selected element moves the selection instead.

The handles and the inspector show the element added last. A field whose value
differs between them shows "Mixed", and the chips are the classes they all have.
A style or class edit reaches every selected element, each where its own style
lives: its class at the frame's breakpoint, or its rule. The whole edit is one
undo step. If one of the elements has no style lienzo can write, none of them
changes. A drag of a handle shows on all of them and does not snap.

Moving, copying and wrapping take them all as one undo step. A move or a wrapper
needs them in one file.

### A layout around elements

Shift A puts the selected elements in a new element that lays them out as they
stand: in a row or a column, with the space between them as its gap and their
alignment as its own. Elements that stand apart in the code join the first one.
The new element is selected, so its direction, gap and alignment are one field
away.

### Copy and paste

Ctrl C copies the code of the selected elements, which can come from any frame
and file. Ctrl V puts it after the selected element, and Ctrl Shift V puts it
inside, as its last children. The file gets the imports the code needs. Code
that uses a value the new place does not have is refused, and the canvas names
the value. The elements of one copy come from one file, and go into files of the
same framework. The code goes to the system's clipboard too, for an editor.

Ctrl Alt C copies how an element looks: its colours, type, padding, borders and
layout. Its size, its margin and its position stay behind. Ctrl Alt V gives that
look to every selected element, as one undo step. Between two elements with
Tailwind classes, the classes go over with their variants. An element styled by
a stylesheet rule gets the values that hold on every screen, written in its
rule.

## Inspector

The panel on the right shows the selected element as the source states it: its
tag, its `file:line:column`, its text and its classes.

- A scale row sets one class of that scale at the frame's breakpoint, or removes
  it when it is already set. The scales are Tailwind's, and show only in a
  project that declares `tailwindcss`.
- A chip is one class. Its × removes it.
- The field under the chips adds any class, for example `md:p-8`.
- The text box replaces the element's text when you leave it. An element that
  holds more than text has a box for each piece, the strings in its expressions
  included. Text from data or a prop names the file it is written in, and is
  edited there. When several places hold the same words, a list under the box
  names them, and the one you choose is edited. lienzo chooses for you when the
  element's file mentions the name around only one of them.
- "Duplicate" copies the element right after itself and selects the copy.
  "Delete" removes it and the canvas offers "Restore", which is undo. Undo
  brings it back and selects it again. To judge a removal first, hide the
  element in "Layers". "Move up" and "Move down" move it past its previous or
  next sibling, and keep it selected.
- The field of "Wrap or insert" names a tag, `div` by default. "Wrap" wraps the
  element in it, "Insert inside" adds an empty one after its last child, and
  "Insert after" adds one after the element. The new element is selected, so its
  text and classes are edited next.

The "Insert" tab lists the components the project exports and the basic
elements, with a search. Drag one onto any page: the line shows where it goes,
and the label names the file it is written in. A click puts it after the
selected element. A component gets its import and a value for each prop it
requires, and is selected, so its props are edited next. One that needs data
only code can give, such as `book`, is listed but cannot be placed. Components
go into files of their own framework, in React, Solid, Vue, Svelte and Astro;
the basic elements go into any file lienzo edits. In a page that Solid or Next
draws only on the server, the new component is selected but has no outline.

Below them, each package the project depends on has a group with the components
it exports for the project's framework. A search opens the groups. A component
that needs a package you have not installed names it, and cannot be placed.

### Images

"Images" in the "Insert" tab shows the image files of the project. Drag one onto
a page, or click it to put it after the selected element. "Add an image" takes
one of your own. You can also drop an image file from your desktop onto a page,
or paste one after the selected element. Your image becomes a file of the
project, in the folder that holds the most images, and one undo takes out both
the file and the `<img>`.

A PNG, JPEG, GIF, WebP or SVG of up to 5 MB is copied as it is. Any other image
the browser can draw is redrawn as a WebP of at most 2000 px a side. On the
playground of the site, an image of your own cannot be added.

For a selected `<img>`, or one that the `Image` component of Next or Astro drew,
the inspector shows its file. "Change" shows another file of the project in its
place, and "Add an image" one of your own. The field below holds the alternative
text, for someone who cannot see the image. When code works out the `src`, the
inspector says so and the file stays.

### Props and styles

In React, Preact, Next and Solid, "Props of" shows the component that drew the
element: a list for a prop with fixed values, such as a variant, a checkbox for
true or false, and a field for text or a number. The first choice of a list
takes the prop out, and names the default when the component has one. A prop the
code computes shows as "computed". When several components drew the element, a
list picks one, and starts at the nearest with a prop to set. The edit reaches
everything that tag draws. After an edit, a memoized component in the same file
may ask you to reload the canvas before you edit it.

Below the style section, the inspector shows each rule of the project's
stylesheets that applies to the element, in the order the page holds them: its
selector, its stylesheet and one row per declaration. The page finds them, and
the source map of each stylesheet names the rule in source. So a plain
stylesheet's `main > #plain` shows, though no class names it, and a CSS module
class shows as `.card`. A Svelte, Vue or Astro component's scoped rule shows as
its block writes it, `h1`, with the component as its file. A rule under
`@media`, `@supports` or `@layer` shows when its conditions hold in the selected
frame, and one under `@container` when the element's container matches, with the
conditions above its selector. The rules of a `::before` or `::after` that the
element draws come last, and only their own rows edit them: a field of the style
section writes the element itself. A rule from Sass does not show. When the
class is one CSS module class, such as `className={styles.card}`, its rule shows
even where the page holds no source map, as in Next.

- A row's field holds the value as the stylesheet states it. A new value is
  written when you leave the field. A colour has a swatch. Transparency shows
  over a checkerboard; `light-dark()` shows its light and dark colours side by
  side. A project variable shows the colour it names.
- The field under the rows adds a declaration typed as `property: value`, for
  example `gap: 8px`.

When the code computes the class in any other way, the inspector says so and
offers no field.

The style section edits CSS properties by group: layout, position, size, space,
text, fill and corners, border, and shadow.

Under the width and the height, three buttons say what decides each. Fixed keeps
the size the element has now. Hug takes the size of what it holds. Fill takes
the room its parent gives. Each writes what the parent needs for it: Fill is
`flex: 1` along a flex row, a stretch across it, and `width: 100%` where nothing
else fills. A width typed or dragged on an element that fills makes it fixed. No
button is pressed when the source says something else, such as `50%`.

The "+" beside Size adds a minimum, a maximum, a ratio or an overflow. A border
or a shadow is added and removed in its heading, and each layer of a shadow has
its own offset, blur, spread and colour. Typing `3` in Columns or Rows makes
three equal tracks. Pressing a chosen italic, underline, case or wrap again
removes it. A field shows the value the browser computes for the element in the
selected frame, so it shows the breakpoint that frame reaches. Colour fields
keep the declaration where the edit writes, when one is known. A new value is
written when you leave the field, and an empty one removes the property. With
Tailwind, the edit writes the class the project's theme names for the value.
With a CSS module class, it writes the rule. Without either, it writes the most
specific rule the inspector shows, and the last of those as specific. It passes
over a rule under a condition and one for a state, such as `.cta:hover`.

A rule can style other elements too. The row over the style section names the
one an edit writes, as "Changes every `main > .cta`". On an element in a state,
such as the current link of a menu, that is still the rule of the whole group,
so its padding changes with the others. What the state's own rule states, such
as the link's colour, is written there, and a second row names it.

The colour swatch opens a picker for lightness, chroma, hue and alpha. It keeps
hex, `rgb()`, `hsl()` or `oklch()` notation, or lets you choose another.
Adjusting a named colour or a variable uses the most common notation among the
project's colour tokens, or hex when there is no clear choice. Out-of-sRGB OKLCH
colours stay intact and are marked. Choose the light or dark half to edit it
separately. The value can also be typed, or sampled from the screen where the
browser offers an eyedropper. Text colours show a contrast ratio and a
normal-text AA or AAA rating when their opaque background is known.

Dragging previews the colour in the page; release writes one edit, so one undo
takes it back. Escape during a drag restores the previous colour. Arrow keys
adjust each control; Shift steps by ten. On the area, up and down change
lightness and left and right change chroma. Closing returns focus to the swatch.
The picker lists the project's colour tokens and adds search above twelve.
Choosing one writes `var(--name)` in a rule.

For other properties, the diamond at the end of a field, shown while you point
at it, lists the [tokens](#tokens) the property can take, with the one in use
marked. Spacing tokens show for sizes, padding, margin and gap, and so on. The
edit writes the token by name: the class `pt-gutter` with Tailwind,
`padding-top: var(--spacing-gutter)` in a rule. A property no token fits has no
diamond.

When you type a value that equals a token, the value is written, and a notice
offers up to three such tokens, as "Use --spacing-gutter". Pressing one writes
the token in its place. The offer goes when the selection changes.

In a frame that a Tailwind breakpoint reaches, as `xl` at 1280 px, the row over
the style section offers "From 1280 px (xl)", the default, and "All screens".
The first writes `xl:pt-5`, so narrower frames keep their style. The second
writes `pt-5`. See [`style.set`](commands.md#style).

↑ and ↓ step an amount, ten times as far with Shift and a tenth as far with Alt,
and so does a drag on the icon before it. The page shows each step, and leaving
the field writes the last one. Escape brings the old value back. Enter on a
value the property does not take says so and writes nothing.

A field that holds one amount takes a sum: `120*2`, `16px + 4` or `(8 + 4) * 2`.
A number without a unit takes the unit the field showed, unless the property
takes a plain number, as `line-height` does. What CSS could read as a value,
such as `16/9` or `4px -2px`, is written as you type it, and so is a sum of
different units. The rows of a rule, the tokens and a story's numbers take sums
too.

When an edit writes a rule, and that rule is repeated under an `@media` or
`@supports` that holds in the selected frame, the row offers "Only with" and
that condition, the default, and "All screens". The first writes the rule under
the condition, and the second the rule outside any at-rule.

When no such rule holds, the row offers "All screens", the default, and "From
1280 px", the widest breakpoint the frame reaches. The second adds an `@media`
block after the rule. The breakpoints are the `min-width` queries of the
project's stylesheets, or 640, 768, 1024 and 1280 px when they have none.

Each edit is a [command](commands.md). When a command refuses, the reason shows
at the bottom of the window. "Leave for an agent" makes a [note](#notes) of the
edit on its element, for an agent to make in source by hand: the project, the
command, each parameter as the canvas sent it, and the reason. "Copy for an
agent" copies the same text. Where the browser refuses the clipboard, as on an
http address other than localhost, the same text shows for you to select.

When one source element draws several nodes, as in a list, the inspector says
how many. An edit reaches all of them.

### Attributes of a package

A package can give an attribute a meaning on any element, such as an entrance
that `data-enter="rise"` plays. The inspector shows those attributes under the
name of the package, each with a list of its values. The first choice takes the
attribute out. A package declares them in a
[web-types](https://github.com/JetBrains/web-types) file that its `package.json`
names, which editors read too.

### State and animation

The "State" section, near the end of the inspector, shows the selected element
under a state a pointer or key would put it in, and lists the frame's
animations.

- The `:hover`, `:focus`, `:focus-visible` and `:active` buttons hold the
  element in that state. The bridge cannot make the browser hold a real
  pseudo-class, so it copies each rule of the page's stylesheets that names one
  under an attribute it sets on the element. An ancestor of a hovered or active
  element is marked too, as the browser does. A `@media (hover: hover)` wrapper
  is dropped from the copy, so the state shows on a page that reports no hover.
  Rules inside `@layer` are copied outside it, so they win a tie with unlayered
  rules. The state ends when the selection changes, and a full reload of the
  page drops it.
- Each animation, CSS animation, CSS transition or script, has a slider over its
  duration. A transition on its way is left out, since it is over at once, and
  an animation that ends leaves the list. The list shows the first 8; "Show
  more" lists the rest. Moving a slider pauses that animation at that time.
  "Pause" and "Resume" act on every animation of the frame. A script animation
  library that writes styles on each frame has no entry; read its styles in the
  inspector.

Neither changes the source, so nothing reaches Changes.

## Layers

The panel on the left has nine tabs: "Layers", "Insert", "Tokens", "Stories",
"Flow", "Notes", "Changes", "History" and ["Problems"](#problems). "Layers"
shows the page of the selected element's frame, the last selected frame, or the
first frame, as a tree. A row is one element that a source tag drew, with its
tag and its first words. The outermost element of a component carries the
component's name, and the tooltip of a row its `file:line:column`. Nodes that no
tag of the project drew, such as a library component's own markup, are left out,
and their children move up to the nearest drawn element.

A page with no stamped element at all shows every element of its body instead,
dimmed. Such an element can be selected and read: the inspector lists its
computed `display`, size, colours and font size, and offers no edit, because no
source line is known for it.

- A click on a row selects its element, so a parent or a child that the pointer
  cannot reach in the frame is one click away. Shift-click adds it.
- Pointing at a row outlines its element in the frame.
- Dragging a row moves its element in the source. The top of another row means
  before that element, the bottom after it, and the middle inside it, as its
  last child. A row that cannot take the element shows no line. Dragging a
  selected row moves every selected element, and Alt puts copies there instead.
- The arrow before a row folds or unfolds its children.
- A click in a frame selects the row and unfolds the rows above it.
- Tab enters or leaves the tree. Up and Down select the previous or next visible
  row, and Home and End select the first or last. Right opens a row or enters
  its first child. Left closes a row or selects its parent. Shift with Up or
  Down adds rows to the selection. Enter selects the first child as it does on
  the canvas, and the other canvas shortcuts still work.
- The eye at the end of a row hides every node of that element in the frame. The
  source and the layout stay, and nothing reaches Changes. The frame keeps the
  element hidden while the canvas is open, across a reload of the page. A page
  with no stamped element has no eye.

The tree follows the page as it reloads.

Ctrl F opens Layers and focuses its search. Search finds elements by tag, text,
component name or file, without regard to case. Matching rows appear with their
ancestors dimmed and open, and the field shows how many match. Enter selects the
first match. Down moves into the tree. Escape clears the search; another Escape
leaves the field. Clearing the search restores the branches you had closed.

## Tokens

The "Tokens" tab lists the project's design tokens: the variables its
stylesheets declare in `@theme` and on `:root`. A name in a Tailwind namespace
goes under it: `--color-brand` shows as `brand` under `color`. Any other name
shows whole. A colour, such as `--paper`, is under `color` too, and the rest go
under a prefix they share or under `other`.

- The field holds the value as the stylesheet states it. A new value is written
  when you leave the field.
- A colour swatch opens the same picker as an inspector field. A token has no
  page preview: dragging changes the picker, and release writes the token once.
- The value a theme gives a token has its own field under the token, as `dark`
  for `.dark` and `system dark` for a page that follows the system. Every
  element that uses the token changes in every frame.
- While a frame shows a theme that gives a token no value, the token's row
  offers "+ dark". It opens an empty field, and what you type there becomes the
  theme's value.

### The design system

"Open the design system", on top of the tab and in Ctrl K, shows every token and
component of the project on one sheet. It is read from the source each time it
opens. A colour that a theme changes shows both values side by side. The
components are the project's own first, then those of each package, the most
used first. The number beside a name is how many places use it.

Choosing one lists those places by file. A token's values can be changed there
too. Pressing an element closes the sheet and selects that element on the
canvas, or says "Not on an open page". What counts as a use is in
[commands.md](commands.md#the-design-system).

## Stories

In a project with stories, the "Stories" tab lists the args of each story a
frame draws: the literal values the story states in its own `args` object.

- A string or number arg has a field. A new value is written when you leave the
  field.
- A boolean arg has a checkbox.
- An arg the source computes shows as "computed" and takes no edit.

The edit rewrites the stories file, and Storybook redraws the story. The
commands are in [commands.md](commands.md#stories).

## Flows

The "Flow" tab records a flow and saves it as a frame with
[`steps`](configuration.md).

1. Choose a frame and press "Record". The tab starts a new list.
2. Use the page. A click, the text you type into a field and the keys Enter,
   Escape and Tab each become a step. The page acts on them as it does for a
   visitor, and the canvas selects nothing.
3. Press "Stop". Reorder a step with ↑ and ↓, or remove it with ×.
4. Name the flow and press "Save as frame".

A step names its element by its place in the source, with `nth` only when one
tag draws several elements. It also keeps what the element says, which finds it
once an edit has moved its lines. Typing is one `fill` with the field's final
value. Hovering is not recorded, and a `<select>` is not supported.

The save runs [`frame.add`](commands.md#flows), which plays the flow twice and
refuses one that fails to find a target or draws differently each time. It can
take some seconds, and the button says so. When the flow is refused, the tab
shows the reason, and the list stays for you to fix.

"Open its frame" then opens the flow beside its page, and "Open every state"
opens all the flows of a page. Such a frame loads the page, plays the steps and
stays as the last one left it. Its elements are edited like any others. When a
step finds no element within 5 seconds, the frame stops there and a notice names
the step.

- The steps play each time the page loads and each time its picture is drawn, so
  save a flow that can be repeated. One that places an order places many.
- The frames share one browser session. A flow that signs in signs in the others
  too.
- A `hover` reaches the page's scripts, not a `:hover` rule in its CSS.
- A frame keeps the steps it was opened with. After you save a flow again, close
  its frame and open it anew.

## Changes

The "Changes" tab lists each file this canvas's dev server changed since the
last commit, with its diff. The work on a note is listed once its agent is done
or stopped. Type a message and press "Create commit" to commit those files and
no others. A file that also holds changes made outside lienzo shows why, and the
button stays off until you commit that file by hand. The commands are in
[commands.md](commands.md#changes).

## History

The "History" tab lists every step that changed a file, newest first: what it
did, when, in which files, and the name of the agent that did it. The work of an
agent on a note is one step, unless it edits with lienzo's commands, which are a
step each. The steps are kept when the dev server stops. A step you undid stays
in the list, marked "Undone".

A small picture shows the page after the step. Lienzo draws it about two seconds
after the edits rest, so steps made in quick succession share the picture of the
last one, and a step made with no canvas open has none.

Press a step to see its diff, and its picture over the frame where the page is
now. ↑ and ↓ walk the steps. Escape, or selecting anything, goes back to now.

Write a name in "Name this point", such as "Before the new header", to find a
step again. "Only named points" hides the other steps. The picture of a named
step is kept while the step is.

"Since then" shows what changed between the step and now: the diff of each file,
and the frame with the page as it was left of a line and as it is right of it.
Drag the line, or move it with ← and →. Only files that a step changed are
compared, so a file you edited only by hand is not in the diff.

"Return here" puts the files back as they were after that step, and "Return to
the start" as they were before the first one. Only files that later steps
changed are written. A change made to them outside lienzo goes too. A return is
a step of its own, so undo takes it back, with that change.

A visitor who can only view the canvas has no "History" tab.

## Problems

The "Problems" tab starts with the design of the page you work on. lienzo
measures the page as the browser drew it and lists what is almost right:

- Controls side by side of two heights.
- An item that starts up to 4 px off the edge the others share.
- One space in a row or a column a little off the others.
- A corner inside another that does not follow its curve. The inner radius is
  the outer one less the space between them.
- A text size or a corner radius used once or twice, next to one the page uses
  often. A size that the project names in a custom property is not listed.
- A small label in spaced capitals.

A clear difference is a choice, so it is not listed. Point at a line to outline
its element, press it to select the element, and press "Fix" to write the style
that makes it agree. Undo takes the fix back. The list is measured again when
the page changes, at the width of its frame. An agent reads it with
[`frame.review`](commands.md#the-open-canvas).

Below it, "Errors" lists what went wrong, newest first: an error of the
project's dev server, an error of the canvas itself, and on each open page a
script that failed, an unhandled rejection, a `console.error`, a request
answered with 400 or more, a file of another site that did not load, and what
the page's security policy blocked. Each has its page, its time and how often it
came. "Copy" copies one, to paste to an agent. An agent reads the list with
[`problem.list`](commands.md#problems).

A page's problems go when its frame loads again. "Clear the list" empties it.

On your own machine the list stays there. In a hosted session the tab also has a
form that sends your words and the list to the people who make lienzo
([what a session keeps](cloud.md#what-a-session-keeps)).

## Notes

Leave a note where you want an agent to change something:

1. Select one or more elements.
2. Write what should change in "Note for an agent" and press Enter.
3. Press "Show note" in the message that appears, then "Start Claude Code" or
   "Start Codex" ([below](#start-an-agent-on-each-note)). Or tell an agent you
   already have open to do the notes. That one needs lienzo's MCP server
   ([commands.md](commands.md#mcp)).

For an empty space, or for a part of the page that is no one element, press A or
"Draw an area" and drag a box on a page. Write what should change there and
press Enter. The agent gets the box, the elements in it and a picture of the
page with the box outlined.

To show what you mean, or to give the agent something to work from, paste or
drop an image or a file into the note, or press "Add file". A file is a PDF or a
text, such as a CSV, of up to 10 MB. Save a spreadsheet as CSV first. A note or
a reply takes up to 6 images and files. A large image is made smaller first.
Press an image or a file to take it out before you send it. Ask for it on the
page, such as "Link our menu here", and the agent copies it into the project.

Each note has a number, pinned to its elements or its area in every frame that
draws them. The "Notes" tab lists the notes with their threads. Press a pin to
find its note there, and press a note to select its elements.

A note waits for an agent, then names the agent that has it, and leaves the list
when it is done. The agent can ask you something in the thread. Your reply opens
the note again, for the next time you send an agent.

A finished note says how many files changed while the agent had it. Press "Show
done", then "Undo changes" to take that work back in one step, however the agent
edited the files. "Redo changes" puts it back. A file that changed after the
agent finished stays as it is, and so does one you edited on the canvas while
the agent worked. A file you edited elsewhere in that time counts as the
agent's. This needs the project to be in a git repository.

On a shared canvas, everyone with an editor link can leave notes, and your agent
reads them. A message shows its writer's GitHub login, or "Guest" when they did
not sign in. Read them before you send an agent to do the notes.

### Start an agent on each note

Open the "Notes" tab and press "Start Claude Code" or "Start Codex". The agent
does the notes that wait, then each new one as you leave it, on your own
account. The tab offers the agents installed on the machine that runs
`lienzo dev`, and you have to be signed in to the one you start. The first start
downloads a small adapter for it into `~/.cache/lienzo`. The tab says which
agent is ready, which note it has and what it answered.

One agent runs at a time. Press "Stop the agent" before you start another. A
note it had not finished waits for your reply. The agent also stops when
`lienzo dev` does. Only the person who runs `lienzo dev` can start or stop it,
not a guest on a shared canvas.

To start one with the canvas, name it in the command:

```sh
bunx @risinghq/lienzo dev --agent claude
```

Claude does two notes at once when their elements are in different files. Notes
on the same file go one after another. If both need another file, the second
waits until the first is done with its note, so you can undo each note on its
own. Other agents do one note at a time.

While the agent works, the note and the label on its elements say what it is
doing, for example "claude: Editing Nav.tsx". "Stop" ends the run and keeps what
it changed. When it finishes or asks something, a message appears on the canvas,
with "Show note" to open the thread, and a dot marks the browser tab if you are
in another one.

A note this agent finished shows its elements before and after the work, drawn
in Chrome at the size of the frame you left the note from. Press a picture to
open it at full size. A note that asks for versions has none, since the versions
open side by side.

Another agent works by the command that starts it, when it speaks the
[Agent Client Protocol](https://agentclientprotocol.com): `--agent "goose acp"`.

- When the agent asks something, your reply starts it again.
- A reply while it works stops it, and it starts over with what you added.
- After "Stop", it leaves the note alone until you reply.
- It starts on a guest's note only after you reply to it.
- When it fails, the thread says why.

lienzo answers when the agent asks for permission: it allows lienzo's own tools
and the project's files, except those in `.git`, lets it read the files you
added to the note, and refuses the rest. It gives the agent no tool that
commits. Claude runs without a shell and without your Claude Code settings.
Codex runs in its sandbox, which writes only in the project and has no network.
Another agent follows its own settings and may run commands without asking, so
check them first.

## Versions

To choose between looks, select an element, write what you want in "Note for an
agent" and choose "Write 3 versions to compare", or 1 or 2. The agent writes
each version in the source beside the element, and each opens in its own frame,
scrolled to it. The frame you started from shows the original.

For something that is not on the page yet, drag "Ask an agent" from the "Insert"
tab to where it goes, say what it is, and choose how many versions to see. The
frame you started from then shows the first one.

- "Keep" makes that version the only one in the source and closes the other
  frames. "Keep" on the original turns the others down. "Restore" or an undo
  brings them all back. An import or a style that only a removed version used
  stays in the source.
- "Close versions" closes the frames and leaves the source as it is.
- Above any frame whose page holds versions stand their names. Click one to see
  it in that frame, "Keep" to choose it, or "Compare" to open them all side by
  side again.

Outside the canvas, the site shows the original, or the first version of
something new. "Create commit" refuses a file that still holds versions.

## Agents

An agent that runs lienzo's CLI or MCP server on the same project reads the
selection and the frames from the open canvas, so you can select an element and
tell the agent to change "this". The agent can also draw a frame to an image to
see what you see. Keep one canvas open: with two, the agent cannot tell which
selection you mean. The commands are in
[commands.md](commands.md#the-open-canvas).

A teal outline with the agent's name shows where an agent works, in every frame
that draws the element. It stays on the elements of a note while an agent has
the note and has not replied, and shows for four seconds on an element an agent
edits with a command. Edits an agent makes to the files itself, without a note,
show no outline.

An agent edit runs on the canvas, so it joins the same undo history and shows in
"Changes" beside yours. You can check it there, undo it, or refine it by hand.
For a hosted session, point the agent at the session with `--canvas`
([commands.md](commands.md#mcp)).

## Undo

Undo steps back through source edits and frame changes in the order they were
made. Adding, moving, resizing, duplicating, tidying and removing frames can be
undone. A drag or a move of several frames is one step. A frame step changes no
source file, including files an agent edited. Redo puts the step back. Both go
on where they were after the dev server restarts.

If a file changed outside lienzo since a source edit, undo refuses, so it never
overwrites that change, and the edits before it are out of its reach. Return to
one of them in ["History"](#history) instead. Frame steps remain. Undo and redo
of an element duplicate or removal select the element that edit started from or
left. After an edit of several elements they stay selected, except the ones it
removed.

An edit made outside the canvas, by an agent or in your editor, does not lose
the selection either. It moves to where the element is now. When the element is
gone from its file, the inspector says so.
