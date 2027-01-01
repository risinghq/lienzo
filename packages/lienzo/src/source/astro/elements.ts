import { parse as parseAstro } from "@astrojs/compiler-rs";
import type { Signature } from "../component.ts";
import { defaultImportsOf, isNode, memberOf, type Node } from "../estree.ts";
import { imageTagsOf } from "../image-tag.ts";
import { elementsOf } from "../jsx/elements.ts";
import type { Attribute, Element, StyleBlock } from "../language.ts";
import { nameOf, unwrapped } from "../literal.ts";
import { stringsIn, type Named } from "../pieces.ts";
import type { Single } from "../single.ts";

// Lowercase tags Astro consumes rather than draws. An attribute on a
// `<script>` also turns off Astro's processing of it.
const CONSUMED = new Set(["script", "style", "slot"]);

// Directives that set an element's content from an expression.
const CONTENT = new Set(["set:html", "set:text"]);

// Astro's compiler reads a component into the ESTree AST of oxc: the
// frontmatter as a program, the template as JSX nodes.
function parse(file: string, source: string): Node {
  const { ast, diagnostics } = parseAstro(source);

  const first = diagnostics.find((diagnostic) => diagnostic.severity === "error");
  if (first) throw new Error(`${file}: ${first.text}`);

  return ast as Node;
}

// `class:list` merges into `class` at render, so it reads as a computed
// `class`.
function astroAttribute(attribute: Attribute): Attribute {
  if (attribute.name !== "class:list") return attribute;

  const { start, end } = attribute;
  return {
    name: "class",
    start,
    end,
    value: attribute.value && { ...attribute.value, literal: undefined, member: undefined },
  };
}

function astroElement(element: Element): Element {
  const attributes = element.attributes.map(astroAttribute);
  const computed = element.attributes.some((attribute) => CONTENT.has(attribute.name));

  return {
    ...element,
    host: element.host && !CONSUMED.has(element.name),
    attributes,
    text: computed ? undefined : element.text,
    pieces: computed ? [] : element.pieces,
  };
}

// Every element of the template, in source order. Throws on a syntax error.
export function elements(file: string, source: string): Element[] {
  const root = parse(file, source);
  const { program } = root.frontmatter as { program: Node };

  return elementsOf(source, root, imageTagsOf(program)).map(astroElement);
}

export function strings(file: string, source: string): Named[] {
  return stringsIn(parse(file, source));
}

// The props of a component: the type it names `Props`, and the pattern that
// takes them from `Astro.props`.
function astroSignature(program: Node): Signature {
  const statements = (program.body as Node[]).map((one) =>
    isNode(one.declaration) ? one.declaration : one,
  );
  const type = statements.find((one) => nameOf(one.id) === "Props");
  const taken = statements
    .flatMap((one) => (one.declarations ?? []) as Node[])
    .find(({ init }) => {
      const member = isNode(init) ? memberOf(unwrapped(init)) : undefined;
      return member?.object === "Astro" && member.property === "props";
    });

  return { type, pattern: taken?.id as Node | undefined };
}

const FENCE = "---";

// The component a file is. Its script is the frontmatter, whose own parser
// takes the `return` that no module has at its top level.
export function single(file: string, source: string): Single {
  const root = parse(file, source);
  const { program, end } = root.frontmatter as Node & { program: Node };
  const drawn = elementsOf(source, root);
  const slot = drawn.find(
    ({ name, attributes }) => name === "slot" && !attributes.some((one) => one.name === "name"),
  );
  const start = source.indexOf(FENCE) + FENCE.length;

  return {
    scripts: end > 0 ? [{ start, end: end - FENCE.length, registers: true }] : [],
    program,
    signature: astroSignature,
    text: slot !== undefined,
    tags: drawn.flatMap(({ name }) => (/^[A-Z]/.test(name) ? [name] : [])),
  };
}

// The style blocks Astro compiles, scoped or global, in the order it numbers
// them. It skips an empty one, and leaves an inline one in the page as it is.
export function styles(file: string, source: string): StyleBlock[] {
  return elementsOf(source, parse(file, source)).flatMap(({ name, attributes, text }) => {
    const named = (wanted: string) => attributes.find((attribute) => attribute.name === wanted);
    if (name !== "style" || !text || named("is:inline")) return [];

    const lang = named("lang")?.value?.literal;

    return [{ start: text.start, css: source.slice(text.start, text.end), lang }];
  });
}

// The default imports of the frontmatter, which the template sees.
export function defaultImports(file: string, source: string): Map<string, string> {
  const frontmatter = parse(file, source).frontmatter as { program: Node };

  return defaultImportsOf(frontmatter.program);
}
