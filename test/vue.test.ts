import { expect, test } from "bun:test";
import { positionOf } from "../src/source/location.ts";
import { moduleClass } from "../src/source/modules.ts";
import { patchClasses, patchText } from "../src/source/patch.ts";
import { stamp } from "../src/source/stamp.ts";
import { vue } from "../src/source/vue/vue.ts";

const file = "src/Card.vue";

const source = `<script setup lang="ts">
import Item from "./Item.vue";
import styles from "./card.module.css";
const tone = "a";
</script>

<template>
  <section class="p-2 ñ" :class="[tone, 'extra']">
    <h1 :class="styles.card">Título {{ tone }}</h1>
    <h2 class="a">Set</h2> <h3 :id>Short</h3>
    <p v-bind="rest">a</p>
    <img src="a.png" />
    <b id="b">Hello <i>you</i></b>
    <em v-if="tone">x</em>
    <strong id="empty"></strong>
    <span :class="$style.card">Module</span>
    <Item class="p-1" />
    <u v-for="i in 3">row</u>
    <component :is="tag" />
    <slot name="head" />
    <Teleport to="body"><li>tele</li></Teleport>
  </section>
</template>

<style module>
.card { color: red; }
</style>
`;

// The location of the element whose source starts with `snippet`.
const at = (snippet: string) => {
  const offset = source.indexOf(snippet);
  if (offset < 0) throw new Error(`no ${snippet} in the source`);

  return { file, ...positionOf(source, offset) };
};

test("stamps the elements the browser draws, in v-if, v-for, slots and built-ins", () => {
  const code = stamp(vue, file, source)!.code;
  const stamped = [...code.matchAll(/<([\w:]+) data-lz="([^"]+)"/g)].map(
    ([, name, location]) => `${name} ${location}`,
  );

  expect(stamped).toEqual([
    "section src/Card.vue:8:3",
    "h1 src/Card.vue:9:5",
    "h2 src/Card.vue:10:5",
    "h3 src/Card.vue:10:28",
    "p src/Card.vue:11:5",
    "img src/Card.vue:12:5",
    "b src/Card.vue:13:5",
    "i src/Card.vue:13:21",
    "em src/Card.vue:14:5",
    "strong src/Card.vue:15:5",
    "span src/Card.vue:16:5",
    "u src/Card.vue:18:5",
    "li src/Card.vue:21:25",
  ]);
});

test("a pug template has no elements and says why", () => {
  const pug = `<template lang="pug">\n  section hi\n</template>`;

  expect(() => vue.elements(file, pug)).toThrow(`${file}: the template is pug, not html`);
});

const add = (snippet: string) => patchClasses(source, at(snippet), "class", (list) => `${list} x`);

test.each([
  {
    name: "a literal class beside a :class binding is replaced in its quotes",
    snippet: "<section",
    patch: { ok: true, code: source.replace(`class="p-2 ñ"`, `class="p-2 ñ x"`) },
  },
  {
    name: "an element with no class gets one after its name",
    snippet: "<img",
    patch: { ok: true, code: source.replace(`<img src`, `<img class=" x" src`) },
  },
  {
    name: "a bound class is computed",
    snippet: "<h1",
    patch: { ok: false, reason: "class of <h1> is computed, not a literal" },
  },
  {
    name: "a :x shorthand binds one attribute, not a spread",
    snippet: "<h3",
    patch: { ok: true, code: source.replace(`<h3 :id>`, `<h3 class=" x" :id>`) },
  },
  {
    name: "v-bind spreads props that may carry the class",
    snippet: "<p v-bind",
    patch: { ok: false, reason: "<p> spreads props that may set class" },
  },
])("classes: $name", ({ snippet, patch }) => {
  expect(add(snippet)).toEqual(patch);
});

test.each([
  {
    name: "an element that holds only text",
    snippet: "<p v-bind",
    patch: { ok: true, code: source.replace('<p v-bind="rest">a</p>', '<p v-bind="rest">New</p>') },
  },
  {
    name: "an empty element",
    snippet: `<strong id="empty">`,
    patch: { ok: true, code: source.replace(`"empty"></strong>`, `"empty">New</strong>`) },
  },
  {
    name: "an element that holds an interpolation",
    snippet: "<h1",
    patch: { ok: false, reason: "<h1> holds elements or expressions, not only text" },
  },
  {
    name: "an element that holds an element",
    snippet: `<b id="b">`,
    patch: { ok: false, reason: "<b> holds elements or expressions, not only text" },
  },
  {
    name: "a void element has no content",
    snippet: "<img",
    patch: { ok: false, reason: "<img> has no content" },
  },
])("text: $name", ({ snippet, patch }) => {
  expect(patchText(source, at(snippet), "New")).toEqual(patch);
});

test("v-text makes text computed", () => {
  const bound = source.replace('<h2 class="a">Set</h2>', '<h2 class="a" v-text="tone">Set</h2>');

  expect(patchText(bound, at("<h2"), "New")).toEqual({
    ok: false,
    reason: "<h2> holds elements or expressions, not only text",
  });
});

test.each([
  {
    name: "a member of the default import of a CSS module in :class",
    snippet: "<h1 :class",
    found: { ok: true, file: "src/card.module.css", selector: ".card" },
  },
  {
    name: "$style from <style module> is not an import",
    snippet: "<span :class",
    found: { ok: false, reason: "$style is not a default import" },
  },
  {
    name: "a literal class",
    snippet: "<section",
    found: {
      ok: false,
      reason: "class of <section> is not one CSS module class like {styles.card}",
    },
  },
])("member: $name", ({ snippet, found }) => {
  expect(moduleClass(source, at(snippet), "class")).toEqual(found);
});
