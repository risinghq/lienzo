import { parseSync } from "oxc-parser";
import { isNode, type Node } from "./estree.ts";
import { entryOf, keyOf, literalOf, nameOf, unwrapped, type Literal } from "./literal.ts";

// What a component's source says of the props a person can set: those that
// take text, a number, true or false, or one of a list.
export type Kind = "string" | "number" | "boolean" | Literal[];
export type Declared = { name: string; kind: Kind; fallback: Literal | null };

// A parsed file, and how to reach the ones it imports. `open` gives nothing for
// a module outside the project.
export type Module = {
  file: string;
  program: Node;
  open(specifier: string): Promise<Module | undefined>;
};

// Where a name is declared, once imports and re-exports are followed.
type Found = { module: Module; node: Node };

export function parseModule(file: string, source: string): Node {
  const { program, errors } = parseSync(file, source);
  const first = errors[0];
  if (first) throw new Error(`${file}: ${first.message}`);

  return program as unknown as Node;
}

const listOf = (value: unknown) => (Array.isArray(value) ? value.filter(isNode) : []);
const declarationOf = (statement: Node) =>
  isNode(statement.declaration) ? statement.declaration : statement;
const isNamed = (node: Node, name: string) => isNode(node.id) && node.id.name === name;

function declared(module: Module, name: string): Node | undefined {
  for (const statement of listOf(module.program.body)) {
    const declaration = declarationOf(statement);
    if (isNamed(declaration, name)) return declaration;

    const variable = listOf(declaration.declarations).find((one) => isNamed(one, name));
    if (variable) return variable;
  }

  return undefined;
}

// Files that re-export each other in a ring end here.
const MAX_HOPS = 8;

async function exported(module: Module, name: string, hops: number): Promise<Found | undefined> {
  if (hops > MAX_HOPS) return undefined;
  const stars: string[] = [];

  for (const statement of listOf(module.program.body)) {
    const from = isNode(statement.source) ? (statement.source.value as string) : undefined;

    if (statement.type === "ExportDefaultDeclaration" && name === "default") {
      const node = statement.declaration as Node;
      return node.type === "Identifier"
        ? find(module, node.name as string, hops + 1)
        : { module, node };
    }
    if (statement.type === "ExportAllDeclaration" && from && !statement.exported) stars.push(from);
    if (statement.type !== "ExportNamedDeclaration") continue;

    const specifier = listOf(statement.specifiers).find((one) => nameOf(one.exported) === name);
    const local = nameOf(specifier?.local);
    if (local === undefined) continue;
    if (from === undefined) return find(module, local, hops + 1);

    const next = await module.open(from);
    return next && exported(next, local, hops + 1);
  }

  const node = name === "default" ? undefined : declared(module, name);
  if (node) return { module, node };

  for (const from of stars) {
    const next = await module.open(from);
    const found = next && (await exported(next, name, hops + 1));
    if (found) return found;
  }

  return undefined;
}

async function find(module: Module, name: string, hops = 0): Promise<Found | undefined> {
  const node = declared(module, name);
  if (node) return { module, node };

  for (const statement of listOf(module.program.body)) {
    if (statement.type !== "ImportDeclaration") continue;

    const specifier = listOf(statement.specifiers).find((one) => nameOf(one.local) === name);
    if (!specifier || specifier.type === "ImportNamespaceSpecifier") continue;

    const wanted =
      specifier.type === "ImportDefaultSpecifier" ? "default" : nameOf(specifier.imported);
    const next = await module.open((statement.source as Node).value as string);
    return next && wanted ? exported(next, wanted, hops + 1) : undefined;
  }

  return undefined;
}

const typeOf = (node: unknown) =>
  isNode(node) && isNode(node.typeAnnotation) ? (node.typeAnnotation as Node) : undefined;
const innerType = (annotation: Node | undefined) =>
  annotation?.type === "TSTypeAnnotation" ? typeOf(annotation) : annotation;
const typeArguments = (node: Node) =>
  isNode(node.typeArguments) ? listOf(node.typeArguments.params) : [];

// The last part of `React.forwardRef` or `forwardRef`.
function lastName(node: unknown): string | undefined {
  if (!isNode(node)) return undefined;

  return nameOf(node) ?? nameOf(node.property) ?? nameOf(node.right);
}

const FUNCTIONS = ["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"];
const WRAPPERS = ["memo", "forwardRef"];
const COMPONENT_TYPES = ["FC", "FunctionComponent"];

type Signature = { type?: Node; pattern?: Node };

// The props a component takes: the type, and the pattern that reads them.
function signatureOf(node: Node): Signature {
  const value = unwrapped(node);

  if (FUNCTIONS.includes(value.type)) {
    const [first] = listOf(value.params);
    const pattern = first?.type === "AssignmentPattern" ? (first.left as Node) : first;
    return { type: innerType(typeOf(pattern)), pattern };
  }

  if (value.type === "CallExpression" && WRAPPERS.includes(lastName(value.callee) ?? "")) {
    const [first] = listOf(value.arguments);
    const inner = first ? signatureOf(first) : {};
    const [one, two] = typeArguments(value);
    const stated = lastName(value.callee) === "forwardRef" ? two : one;
    return { ...inner, type: stated ?? inner.type };
  }

  if (value.type === "VariableDeclarator" && isNode(value.init)) {
    const inner = signatureOf(value.init);
    const type = innerType(typeOf(value.id));
    const stated = COMPONENT_TYPES.includes(lastName(type?.typeName) ?? "")
      ? type && typeArguments(type)[0]
      : undefined;
    return { ...inner, type: stated ?? inner.type };
  }

  return {};
}

const EMPTY = ["TSUndefinedKeyword", "TSNullKeyword"];
const KEYWORDS: Record<string, Kind> = {
  TSStringKeyword: "string",
  TSNumberKeyword: "number",
  TSBooleanKeyword: "boolean",
};

const isList = (kind: Kind | undefined): kind is Literal[] => Array.isArray(kind);

async function keysOf(module: Module, name: string): Promise<Kind | undefined> {
  const found = await find(module, name);
  const object = found && isNode(found.node.init) ? unwrapped(found.node.init) : undefined;
  if (object?.type !== "ObjectExpression") return undefined;

  return listOf(object.properties).flatMap((property) => keyOf(property) ?? []);
}

async function kindOf(module: Module, type: Node, hops = 0): Promise<Kind | undefined> {
  if (hops > MAX_HOPS) return undefined;
  const keyword = KEYWORDS[type.type];
  if (keyword) return keyword;

  if (type.type === "TSParenthesizedType") return kindOf(module, typeOf(type)!, hops + 1);

  if (type.type === "TSLiteralType" && isNode(type.literal)) {
    const value = literalOf(type.literal);
    return value === null ? undefined : [value];
  }

  if (type.type === "TSUnionType") {
    const members = listOf(type.types).filter((member) => !EMPTY.includes(member.type));
    const kinds = await Promise.all(members.map((member) => kindOf(module, member, hops + 1)));
    // `string | number` or `string | ReactNode` still takes text.
    if (!kinds.every(isList)) return kinds.includes("string") ? "string" : kinds.find((k) => k);
    const values = [...new Set(kinds.flat())];
    return values.length > 0 && values.every((value) => typeof value === "boolean")
      ? "boolean"
      : values;
  }

  if (type.type === "TSTypeOperator" && type.operator === "keyof") {
    const name = nameOf(typeOf(type)?.exprName);
    return name === undefined ? undefined : keysOf(module, name);
  }

  const name = type.type === "TSTypeReference" ? nameOf(type.typeName) : undefined;
  const found = name === undefined ? undefined : await find(module, name);
  if (found?.node.type !== "TSTypeAliasDeclaration") return undefined;

  return kindOf(found.module, typeOf(found.node)!, hops + 1);
}

// The variants of `cva("base", { variants, defaultVariants })`.
async function variantsOf(module: Module, name: string): Promise<Declared[]> {
  const found = await find(module, name);
  const call = found && isNode(found.node.init) ? unwrapped(found.node.init) : undefined;
  const config = call?.type === "CallExpression" ? listOf(call.arguments)[1] : undefined;
  const variants = entryOf(config, "variants");
  if (variants?.type !== "ObjectExpression") return [];

  const defaults = entryOf(config, "defaultVariants");

  return listOf(variants.properties).flatMap((property) => {
    const variant = keyOf(property);
    const choices = isNode(property.value) ? unwrapped(property.value) : undefined;
    if (variant === undefined || choices?.type !== "ObjectExpression") return [];

    const values = listOf(choices.properties).flatMap((choice) => keyOf(choice) ?? []);
    const kind: Kind = values.every((value) => value === "true" || value === "false")
      ? "boolean"
      : values;
    const fallback = entryOf(defaults, variant);

    return [{ name: variant, kind, fallback: fallback ? literalOf(fallback) : null }];
  });
}

async function memberOf(module: Module, member: Node): Promise<Declared[]> {
  const name = member.type === "TSPropertySignature" ? nameOf(member.key) : undefined;
  const type = innerType(typeOf(member));
  const kind = type && (await kindOf(module, type));

  return name !== undefined && kind ? [{ name, kind, fallback: null }] : [];
}

const each = async (nodes: Node[], read: (node: Node) => Promise<Declared[]>) =>
  (await Promise.all(nodes.map(read))).flat();

// Types that hold the props of their first argument.
const AROUND = ["PropsWithChildren", "Partial", "Readonly", "Required", "Omit", "Pick"];

async function namesIn(module: Module, type: Node | undefined): Promise<Literal[]> {
  const kind = type && (await kindOf(module, type));

  return isList(kind) ? kind : [];
}

async function membersOf(module: Module, type: Node, hops = 0): Promise<Declared[]> {
  if (hops > MAX_HOPS) return [];
  const into = (node: Node) => membersOf(module, node, hops + 1);

  if (type.type === "TSParenthesizedType") return into(typeOf(type)!);
  if (type.type === "TSTypeLiteral") {
    return each(listOf(type.members), (member) => memberOf(module, member));
  }
  if (type.type === "TSIntersectionType") return each(listOf(type.types), into);
  if (type.type === "TSTypeAliasDeclaration") return into(typeOf(type)!);
  if (type.type === "TSInterfaceDeclaration") {
    const own = await each(listOf((type.body as Node).body), (member) => memberOf(module, member));
    return [...(await each(listOf(type.extends), into)), ...own];
  }

  const named = type.type === "TSInterfaceHeritage" ? type.expression : type.typeName;
  const name = lastName(named);
  const [first, second] = typeArguments(type);
  if (name === undefined) return [];

  if (name === "VariantProps") {
    const variants = nameOf(first?.exprName);
    return variants === undefined ? [] : variantsOf(module, variants);
  }
  if (AROUND.includes(name) && first) {
    const inner = await into(first);
    const names = await namesIn(module, second);
    if (name === "Omit") return inner.filter((prop) => !names.includes(prop.name));
    return name === "Pick" ? inner.filter((prop) => names.includes(prop.name)) : inner;
  }

  const found = nameOf(named) === undefined ? undefined : await find(module, name);
  return found ? membersOf(found.module, found.node, hops + 1) : [];
}

// What `{ size = "m", ...rest }` falls back to, by prop.
function fallbacksOf(pattern: Node | undefined): Map<string, Literal> {
  const found = new Map<string, Literal>();
  if (pattern?.type !== "ObjectPattern") return found;

  for (const property of listOf(pattern.properties)) {
    const name = keyOf(property);
    const held = property.value;
    if (name === undefined || !isNode(held) || held.type !== "AssignmentPattern") continue;

    const value = literalOf(held.right as Node);
    if (value !== null) found.set(name, value);
  }

  return found;
}

// The props of the component a file knows by a name, as its source types them.
// Nothing when the component comes from outside the project.
export async function propsOf(
  module: Module,
  name: string,
): Promise<{ file: string; props: Declared[] } | undefined> {
  const found = await find(module, name);
  if (!found) return undefined;

  const { type, pattern } = signatureOf(found.node);
  const fallbacks = fallbacksOf(pattern);
  const typed = type ? await membersOf(found.module, type) : [];

  // A later member of an intersection or an interface narrows an earlier one.
  const props = new Map(typed.map((prop) => [prop.name, prop]));
  for (const [prop, fallback] of fallbacks) {
    const kind = props.get(prop)?.kind ?? (type ? undefined : (typeof fallback as Kind));
    if (kind) props.set(prop, { name: prop, kind, fallback });
  }

  // The tag's body holds these.
  props.delete("children");

  return { file: found.module.file, props: [...props.values()] };
}
