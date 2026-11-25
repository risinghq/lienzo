import { expect, test } from "bun:test";
import { positionOf } from "../src/source/location.ts";
import { moduleClass } from "../src/source/modules.ts";
import { patchClasses, patchText } from "../src/source/patch.ts";
import { stamp } from "../src/source/stamp.ts";
import { svelte } from "../src/source/svelte/svelte.ts";

const file = "src/Card.svelte";

const source = `<script lang="ts">
  import Item from "./Item.svelte";
  import styles from "./card.module.css";
  let { items, tone, rest } = $props();
</script>

<svelte:head>
  <title>Cards</title>
  <meta name="theme" content="dark" />
</svelte:head>

<section class="p-2 ñ" class:on={tone}>
  <h1 class={tone}>Título</h1>
  <h2 class="a {tone}">{tone}</h2>
  <p {...rest}>a</p>
  <img src="a.png" />
  <b id="b">Hello <i>you</i></b>
  <em id="em">{#if tone}x{/if}</em>
  <strong id="empty"></strong>
  <span class={styles.card}>Module</span>
  <span class={tone.card}>Other</span>
  <Item class="p-1" />
  {#if tone}<u>if</u>{/if}
  {#each items as item}<li>{item}</li>{/each}
  {#snippet row()}<tr>row</tr>{/snippet}
  <svelte:element this="div" />
</section>

<style lang="scss">
  $gap: 4px;
  section { gap: $gap; }
</style>
`;

// The location of the element whose source starts with `snippet`.
const at = (snippet: string) => {
  const offset = source.indexOf(snippet);
  if (offset < 0) throw new Error(`no ${snippet} in the source`);

  return { file, ...positionOf(source, offset) };
};

test("stamps the elements the browser draws, in blocks, snippets and the head", () => {
  const code = stamp(svelte, file, source)!.code;
  const stamped = [...code.matchAll(/<([\w:]+) data-lz="([^"]+)"/g)].map(
    ([, name, location]) => `${name} ${location}`,
  );

  expect(stamped).toEqual([
    "meta src/Card.svelte:9:3",
    "section src/Card.svelte:12:1",
    "h1 src/Card.svelte:13:3",
    "h2 src/Card.svelte:14:3",
    "p src/Card.svelte:15:3",
    "img src/Card.svelte:16:3",
    "b src/Card.svelte:17:3",
    "i src/Card.svelte:17:19",
    "em src/Card.svelte:18:3",
    "strong src/Card.svelte:19:3",
    "span src/Card.svelte:20:3",
    "span src/Card.svelte:21:3",
    "u src/Card.svelte:23:13",
    "li src/Card.svelte:24:24",
    "tr src/Card.svelte:25:19",
  ]);
  expect(code).toContain(`<style lang="scss">\n  $gap: 4px;`);
});

const add = (snippet: string) => patchClasses(source, at(snippet), "class", (list) => `${list} x`);

test.each([
  {
    name: "a literal class beside a class: directive is replaced in its quotes",
    snippet: "<section",
    patch: { ok: true, code: source.replace(`class="p-2 ñ"`, `class="p-2 ñ x"`) },
  },
  {
    name: "an element with no class gets one after its name",
    snippet: "<img",
    patch: { ok: true, code: source.replace(`<img src`, `<img class=" x" src`) },
  },
  {
    name: "an expression is computed",
    snippet: "<h1",
    patch: { ok: false, reason: "class of <h1> is computed, not a literal" },
  },
  {
    name: "a literal with an expression inside is computed",
    snippet: "<h2",
    patch: { ok: false, reason: "class of <h2> is computed, not a literal" },
  },
  {
    name: "a spread may carry the class",
    snippet: "<p {...rest}",
    patch: { ok: false, reason: "<p> spreads props that may set class" },
  },
])("classes: $name", ({ snippet, patch }) => {
  expect(add(snippet)).toEqual(patch);
});

test.each([
  {
    name: "an element that holds only text",
    snippet: "<p {...rest}",
    patch: { ok: true, code: source.replace("<p {...rest}>a</p>", "<p {...rest}>New</p>") },
  },
  {
    name: "an empty element",
    snippet: `<strong id="empty">`,
    patch: { ok: true, code: source.replace(`"empty"></strong>`, `"empty">New</strong>`) },
  },
  {
    name: "an element that holds an expression",
    snippet: "<h2",
    patch: { ok: false, reason: "<h2> holds elements or expressions, not only text" },
  },
  {
    name: "an element that holds a block",
    snippet: `<em id="em">`,
    patch: { ok: false, reason: "<em> holds elements or expressions, not only text" },
  },
  {
    name: "an element that holds an element",
    snippet: `<b id="b">`,
    patch: { ok: false, reason: "<b> holds elements or expressions, not only text" },
  },
  {
    name: "a void element",
    snippet: "<img",
    patch: { ok: false, reason: "<img> holds elements or expressions, not only text" },
  },
])("text: $name", ({ snippet, patch }) => {
  expect(patchText(source, at(snippet), "New")).toEqual(patch);
});

test.each([
  {
    name: "a member of the default import of a CSS module",
    snippet: "<span class={styles",
    found: { ok: true, file: "src/card.module.css", selector: ".card" },
  },
  {
    name: "a member of an object that is not an import",
    snippet: "<span class={tone",
    found: { ok: false, reason: "tone is not a default import" },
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
