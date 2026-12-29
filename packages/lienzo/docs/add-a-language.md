# Add a language

A language teaches lienzo to read one kind of template file. The commands and
the canvas reach it through the `Language` type in
[language.ts](../src/source/language.ts), which
[architecture.md](architecture.md#languages) describes. A language only reads.
The stamp and every answer of `tagAt`, refusals included, are built from what it
reads. The Svelte language in [src/source/svelte/](../src/source/svelte/) is the
example to follow.

1. Make a folder `src/source/<name>/`. Write `elements(file, source)` there. It
   parses the file with the language's own parser and returns an `Element` for
   each element, in source order:
   - `start` is the offset of its `<`, `nameEnd` the end of its name, and `end`
     the offset after its closing tag, or after its opening tag when it has
     none.
   - `container` numbers the list of siblings the element stands in: the file's
     top level, an element's children, or a block's. Siblings share the number.
     Leave it out where the code holds the element as one value, such as an
     expression or a returned element, because a sibling there breaks the code.
     `element.duplicate` and `element.remove` refuse such an element.
   - `region` is the stretch of markup the element stands in, with the names
     that the code around it binds or tests. `inside` is set when a directive of
     the element itself starts the region of its children. `reads()` returns the
     names its code uses, children included. A move compares them. `binds()`
     returns the names its own code gives its children, such as a loop's `item`.
     A region has a `binds()` too. A paste leaves those names alone and looks
     for the others where the code lands.
   - `chain` is set for an element whose place among its siblings the language
     fixes. `"first"` starts such a run, as Vue's `v-if` does, and `"next"`
     follows one, as `v-else` does.
   - `host` is true for an element the browser draws, and false for a component
     or a tag the framework consumes.
   - `attributes` holds each attribute with its span and the span of its value,
     quotes or braces included. `literal` is the value when the source states
     all of it. `member` is set when the value is one expression like
     `{styles.card}`; [estree.ts](../src/source/estree.ts) reads it from an
     ESTree expression.
   - `spread` is true when the element spreads props.
   - `text` is the span between the tags when it holds only text.
   - `pieces` holds the text outside its child elements: runs between tags, and
     the strings its expressions can give. `keys` returns the names those
     expressions read. `stringsOf` and `keysRead` in
     [pieces.ts](../src/source/pieces.ts) read both from an ESTree expression.

   It throws on a syntax error.

2. Write `defaultImports(file, source)`, the path each default import of the
   file names. `defaultImportsOf` in [estree.ts](../src/source/estree.ts) reads
   an ESTree program. Write `strings(file, source)`, the strings its scripts
   name, with `stringsIn` in [pieces.ts](../src/source/pieces.ts).
3. Export a `Language` with the file extensions it reads, and add it to
   `languages` in [language.ts](../src/source/language.ts).
4. If every file of the language writes `class` and not `className`, set the
   language's `classAttribute` to `"class"`, as Svelte, Vue and Astro do. A JSX
   framework that writes `class` instead goes in `loadProject` in
   [project.ts](../src/project/project.ts), as `solid-js` does.
5. Add a fixture under `fixture/<framework>/` and its name to `openCanvas` in
   [test/canvas.ts](../test/canvas.ts). Test the stamp and each answer and
   refusal of `tagAt` with strings, as [svelte.test.ts](../test/svelte.test.ts)
   does. Add a canvas test that selects an element of the fixture and adds a
   class, as [canvas-svelte.test.ts](../test/canvas-svelte.test.ts) does.
6. Run `dev` on the fixture and check that the page's elements carry `data-lz`.
   The plugin's transform runs with `enforce: "pre"` and `order: "pre"`. The
   framework's Vite plugin must compile the file after it.

Then run the checks in [development.md](development.md).
