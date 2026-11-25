# Add a language

A language teaches lienzo to read one kind of template file. The commands and
the canvas reach it through the `Language` type in
[language.ts](../src/source/language.ts), which
[architecture.md](architecture.md#languages) describes. The JSX language in
[src/source/jsx/](../src/source/jsx/) is the example to follow.

1. Make a folder `src/source/<name>/`. Write a reader there that parses a file
   with the language's own parser and lists its elements. Keep the offset of
   each element's `<`, the end of its name, its class attribute and its text.
2. Write `stamp(file, source)`. It adds `data-lz="file:line:column"` after the
   name of each element the browser draws, and leaves components alone. Build
   the location with `formatLocation` and `positionOf` from
   [location.ts](../src/source/location.ts), and the edit and its source map
   with `magic-string`. It returns nothing for a file with no such element.
3. Write `tagAt(file, source, offset)`. It returns the `Tag` of the element
   whose `<` sits at the offset, or nothing.
   - `text`: the text between the tags and its span, or a refusal when the
     element holds anything but text.
   - `classes(attribute)`: the class list and the span of its value with the
     quotes, the offset where a new attribute goes when there is none, or a
     refusal when the value is computed or something else may set it.
   - `member(attribute)`: the object and the property of a value like
     `{styles.card}`, and the path of the default import that names the object,
     or a refusal.
4. Export a `Language` with the file extensions it reads, and add it to
   `languages` in [language.ts](../src/source/language.ts).
5. If the framework writes `class` and not `className`, make `loadProject` in
   [project.ts](../src/project/project.ts) pick `class` when the project depends
   on the framework, as it does for `solid-js`.
6. Add a fixture under `fixture/<framework>/` and its name to `openCanvas` in
   [test/canvas.ts](../test/canvas.ts). Add a test of the stamp, as
   [jsx.test.ts](../test/jsx.test.ts) does, and a canvas test that selects an
   element of the fixture and adds a class, as
   [canvas-solid.test.ts](../test/canvas-solid.test.ts) does.

Then run the checks in [development.md](development.md).
