import { expect, test } from "bun:test";
import { astro } from "../src/source/astro/astro.ts";
import { positionOf } from "../src/source/location.ts";
import { moduleClass } from "../src/source/modules.ts";
import { patchClasses, patchText } from "../src/source/patch.ts";
import { stamp } from "../src/source/stamp.ts";

const file = "src/pages/index.astro";

const source = `---
import Card from "../components/Card.astro";
import styles from "./index.module.css";
const items = ["a", "b"];
---
<!doctype html>
<!-- a comment -->
<html lang="es">
  <body>
    <section class="p-2 ñ" class:list={[tone]}>
      <h1 class={styles.title}>Título</h1>
      <p class:list={["a"]}>List</p>
      <h2 {...rest}>Spread</h2>
      <img src="a.png" />
      <b id="b">Hello <i>you</i></b>
      <div set:html={markup}></div>
      <ul>{items.map((item) => <li>{item}</li>)}</ul>
      <Card class="p-1" />
      <slot name="head" />
      <Fragment><em>in</em></Fragment>
    </section>
    <style>.x { color: red; }</style>
    <script>const b = 1;</script>
  </body>
</html>
`;

// The location of the element whose source starts with `snippet`.
const at = (snippet: string) => {
  const offset = source.indexOf(snippet);
  if (offset < 0) throw new Error(`no ${snippet} in the source`);

  return { file, ...positionOf(source, offset) };
};

test("stamps the elements the browser draws, in expressions and fragments", () => {
  const code = stamp(astro, file, source)!.code;
  const stamped = [...code.matchAll(/<(\w+) data-lz="([^"]+)"/g)].map(
    ([, name, location]) => `${name} ${location}`,
  );

  expect(stamped).toEqual([
    `html ${file}:8:1`,
    `body ${file}:9:3`,
    `section ${file}:10:5`,
    `h1 ${file}:11:7`,
    `p ${file}:12:7`,
    `h2 ${file}:13:7`,
    `img ${file}:14:7`,
    `b ${file}:15:7`,
    `i ${file}:15:23`,
    `div ${file}:16:7`,
    `ul ${file}:17:7`,
    `li ${file}:17:32`,
    `em ${file}:20:17`,
  ]);
});

test("a syntax error throws with the compiler's message", () => {
  expect(() => astro.elements(file, "<div></span>\n")).toThrow(
    `${file}: Closing tag '</span>' has no matching opening tag.`,
  );
});

// The project's attribute is `className`, as a project with React islands
// has; an Astro file still writes `class`.
const add = (snippet: string) =>
  patchClasses(source, at(snippet), "className", (list) => `${list} x`);

test.each([
  {
    name: "a literal class beside class:list is replaced in its quotes",
    snippet: "<section",
    patch: { ok: true, code: source.replace(`class="p-2 ñ"`, `class="p-2 ñ x"`) },
  },
  {
    name: "an element with no class gets one after its name",
    snippet: "<img",
    patch: { ok: true, code: source.replace(`<img src`, `<img class=" x" src`) },
  },
  {
    name: "class:list alone is computed",
    snippet: "<p class:list",
    patch: { ok: false, reason: "class of <p> is computed, not a literal" },
  },
  {
    name: "a spread may carry the class",
    snippet: "<h2",
    patch: { ok: false, reason: "<h2> spreads props that may set class" },
  },
])("classes: $name", ({ snippet, patch }) => {
  expect(add(snippet)).toEqual(patch);
});

test.each([
  {
    name: "an element that holds only text",
    snippet: "<h1",
    patch: { ok: true, code: source.replace(">Título<", ">New<") },
  },
  {
    name: "set:html makes the content computed",
    snippet: "<div set:html",
    patch: { ok: false, reason: "<div> holds elements or expressions, not only text" },
  },
  {
    name: "an element that holds an element",
    snippet: `<b id="b">`,
    patch: { ok: false, reason: "<b> holds elements or expressions, not only text" },
  },
])("text: $name", ({ snippet, patch }) => {
  expect(patchText(source, at(snippet), "New")).toEqual(patch);
});

test.each([
  {
    name: "a member of the default import of a CSS module",
    snippet: "<h1",
    found: { ok: true, file: "src/pages/index.module.css", selector: ".title" },
  },
  {
    name: "class:list is not one member",
    snippet: "<p class:list",
    found: {
      ok: false,
      reason: "class of <p> is not one CSS module class like {styles.card}",
    },
  },
])("member: $name", ({ snippet, found }) => {
  expect(moduleClass(source, at(snippet), "className")).toEqual(found);
});
