import { parse as parseAstro } from "@astrojs/compiler-rs";
import { defaultImportsOf, type Node } from "../estree.ts";
import { elementsOf } from "../jsx/elements.ts";
import type { Attribute, Element } from "../language.ts";
import { stringsIn, type Named } from "../pieces.ts";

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
  return elementsOf(source, parse(file, source)).map(astroElement);
}

export function strings(file: string, source: string): Named[] {
  return stringsIn(parse(file, source));
}

// The default imports of the frontmatter, which the template sees.
export function defaultImports(file: string, source: string): Map<string, string> {
  const frontmatter = parse(file, source).frontmatter as { program: Node };

  return defaultImportsOf(frontmatter.program);
}
