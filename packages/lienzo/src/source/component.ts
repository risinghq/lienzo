import { parseSync } from "oxc-parser";
import { isNode, walk, type Node } from "./estree.ts";
import { held } from "./held.ts";
import { languageOf } from "./language.ts";
import { entryOf, keyOf, literalOf, nameOf, unwrapped, type Literal } from "./literal.ts";
import { declaredBy } from "./scope.ts";
import { onlyScripts, type Single } from "./single.ts";

// What a component's source says of the props a person can set: those that
// take text, a number, true or false, or one of a list.
export type Kind = "string" | "number" | "boolean" | Literal[];
export type Declared = { name: string; kind: Kind; fallback: Literal | null };

// A prop as the types declare it. `kind` is null for one a person cannot set.
// `code` is an empty value of its type, for a kind of null that has one.
type Typed = Omit<Declared, "kind"> & { kind: Kind | null; required: boolean; code?: string };

// A parsed file, and how to reach the ones it imports. `file` is relative to the
// project, or absolute for one of an installed package. `open` gives nothing for
// a module whose source or types cannot be read.
export type Module = {
  file: string;
  source: string;
  program: Node;
  // Set for a file that is one component; its program is that of its scripts.
  single?: Single;
  open(specifier: string): Promise<Module | undefined>;
};

// Where a name is declared, once imports and re-exports are followed.
export type Found = { module: Module; node: Node };

export function parseModule(file: string, source: string): Node {
  const { program, errors } = parseSync(file, source);
  const first = errors[0];
  if (first) throw new Error(`${file}: ${first.message}`);

  return program as unknown as Node;
}

type Read = Pick<Module, "program" | "single">;

// The program of a file, and what it says of itself as one component. Throws on
// a syntax error.
export const readModule = held((file, source): Read => {
  const found = languageOf(file);
  const single = found.ok ? found.language.single?.(file, source) : undefined;
  if (!single) return { program: parseModule(file, source) };
  if (single.program) return { program: single.program, single };

  const lang = single.scripts.find((script) => script.lang)?.lang ?? "js";

  return { program: parseModule(`${file}.${lang}`, onlyScripts(source, single.scripts)), single };
});

const listOf = (value: unknown) => (Array.isArray(value) ? value.filter(isNode) : []);
const declarationOf = (statement: Node) =>
  isNode(statement.declaration) ? statement.declaration : statement;
const isNamed = (node: Node, name: string) => isNode(node.id) && node.id.name === name;

export function declared(module: Module, name: string): Node | undefined {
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

export async function exported(module: Module, name: string, hops = 0): Promise<Found | undefined> {
  if (hops > MAX_HOPS) return undefined;
  if (module.single && name === "default") return { module, node: module.program };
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

// The name a module exports its own declaration under, if it exports it.
export function exportOf(module: Module, name: string): string | undefined {
  for (const statement of listOf(module.program.body)) {
    const { type, declaration } = statement;
    if (type === "ExportDefaultDeclaration" && isNode(declaration)) {
      if ((nameOf(declaration) ?? nameOf(declaration.id)) === name) return "default";
    }
    if (type !== "ExportNamedDeclaration" || isNode(statement.source)) continue;
    if (declaredBy(statement).includes(name)) return name;

    const specifier = listOf(statement.specifiers).find((one) => nameOf(one.local) === name);
    if (specifier) return nameOf(specifier.exported);
  }

  return undefined;
}

export async function find(module: Module, name: string, hops = 0): Promise<Found | undefined> {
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

const FUNCTIONS = [
  "FunctionDeclaration",
  "FunctionExpression",
  "ArrowFunctionExpression",
  // As the types of a package declare one.
  "TSDeclareFunction",
  "TSFunctionType",
];
const WRAPPERS = ["memo", "forwardRef"];
const COMPONENT_TYPES = [
  "FC",
  "FunctionComponent",
  "ForwardRefExoticComponent",
  "MemoExoticComponent",
  "Component",
];

// `stated` are props the code declares by value, and `defaults` the object that
// gives some of them a value when a tag does not.
export type Signature = { type?: Node; pattern?: Node; stated?: Node; defaults?: Node };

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

  if (value.type === "VariableDeclarator") {
    const type = innerType(typeOf(value.id));
    const holder = isNode(value.init) ? value.init : type;
    const inner = holder ? signatureOf(holder) : {};
    const stated = COMPONENT_TYPES.includes(lastName(type?.typeName) ?? "")
      ? type && typeArguments(type)[0]
      : undefined;
    return { ...inner, type: stated ?? inner.type };
  }

  return {};
}

const signatureIn = ({ module, node }: Found) =>
  module.single ? module.single.signature(node) : signatureOf(node);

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
async function variantsOf(module: Module, name: string): Promise<Typed[]> {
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

    const held = fallback ? literalOf(fallback) : null;

    return [{ name: variant, kind, fallback: held, required: false }];
  });
}

const DRAWN = ["ReactNode", "ReactElement", "ReactChild", "Element"];
const LISTS = ["Array", "ReadonlyArray"];

// Code for an empty value of a type a person cannot set, where there is one.
function emptyOf(type: Node): string | undefined {
  if (type.type === "TSFunctionType") return "() => {}";
  if (type.type === "TSArrayType") return "[]";
  if (type.type === "TSTypeOperator" || type.type === "TSParenthesizedType") {
    const inner = typeOf(type);
    return inner && emptyOf(inner);
  }
  if (type.type === "TSUnionType") {
    return listOf(type.types).flatMap((member) => emptyOf(member) ?? [])[0];
  }

  const name = lastName(type.typeName) ?? "";
  if (LISTS.includes(name)) return "[]";

  return DRAWN.includes(name) ? "null" : undefined;
}

async function memberOf(module: Module, member: Node): Promise<Typed[]> {
  const name = nameOf(member.key);
  if (name === undefined) return [];

  const required = !member.optional;
  if (member.type === "TSMethodSignature") {
    return [{ name, kind: null, fallback: null, required, code: "() => {}" }];
  }

  const type = innerType(typeOf(member));
  if (member.type !== "TSPropertySignature" || !type) return [];

  const kind = (await kindOf(module, type)) ?? null;

  return [{ name, kind, fallback: null, required, code: kind ? undefined : emptyOf(type) }];
}

const each = async (nodes: Node[], read: (node: Node) => Promise<Typed[]>) =>
  (await Promise.all(nodes.map(read))).flat();

// Types that hold the props of their first argument.
const AROUND = ["PropsWithChildren", "Partial", "Readonly", "Required", "Omit", "Pick"];

async function namesIn(module: Module, type: Node | undefined): Promise<Literal[]> {
  const kind = type && (await kindOf(module, type));

  return isList(kind) ? kind : [];
}

async function membersOf(module: Module, type: Node, hops = 0): Promise<Typed[]> {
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
    if (name === "Partial") return inner.map((prop) => ({ ...prop, required: false }));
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

async function typedOf(module: Module, signature: Signature): Promise<Map<string, Typed>> {
  const { type, pattern, stated } = signature;
  const typed = type ? await membersOf(module, type) : await statedIn(module, stated);

  // A later member of an intersection or an interface narrows an earlier one.
  const props = new Map(typed.map((prop) => [prop.name, prop]));
  for (const [prop, fallback] of fallbacksOf(pattern)) {
    const kind = props.get(prop)?.kind ?? (type ? undefined : (typeof fallback as Kind));
    if (kind) props.set(prop, { name: prop, kind, fallback, required: false });
  }

  return props;
}

const CONSTRUCTORS: Record<string, Kind> = {
  String: "string",
  Number: "number",
  Boolean: "boolean",
};
const MADE: Record<string, string> = { Array: "[]", Object: "{}", Function: "() => {}" };

// A prop as `title: String` or `title: { type: String, required: true }` states
// it, where `as PropType<T>` narrows the type.
async function statedProp(module: Module, name: string, value: Node): Promise<Typed> {
  const options = value.type === "ObjectExpression" ? value : undefined;
  const type = options
    ? listOf(options.properties).find((one) => keyOf(one) === "type")?.value
    : value;
  const isRequired = entryOf(options, "required");
  const fallback = entryOf(options, "default");

  const cast = isNode(type) && type.type === "TSAsExpression" ? typeOf(type) : undefined;
  const [narrowed] = cast ? typeArguments(cast) : [];
  const made = isNode(type) ? unwrapped(type) : undefined;
  const first = nameOf(made?.type === "ArrayExpression" ? listOf(made.elements)[0] : made) ?? "";
  const kind = (narrowed && (await kindOf(module, narrowed))) ?? CONSTRUCTORS[first] ?? null;

  return {
    name,
    kind,
    fallback: fallback ? literalOf(fallback) : null,
    required: isRequired !== undefined && literalOf(isRequired) === true && !fallback,
    code: kind ? undefined : MADE[first],
  };
}

async function statedIn(module: Module, stated: Node | undefined): Promise<Typed[]> {
  const props = listOf(stated?.properties).flatMap((property) => {
    const name = keyOf(property);
    return name !== undefined && isNode(property.value)
      ? [statedProp(module, name, property.value)]
      : [];
  });

  return Promise.all(props);
}

const isSettable = (prop: Typed): prop is Typed & { kind: Kind } => prop.kind !== null;

// The props of the component a file knows by a name, as its source types them.
// Nothing when the component comes from outside the project.
export async function propsOf(
  module: Module,
  name: string,
): Promise<{ file: string; props: Declared[] } | undefined> {
  const found = await find(module, name);
  if (!found) return undefined;

  const props = await typedOf(found.module, signatureIn(found));

  // The tag's body holds these.
  props.delete("children");

  return { file: found.module.file, props: [...props.values()].filter(isSettable) };
}

const HOLDS_NOTHING = /^(input|img|br|hr|textarea|select)$|^(Input|Img|TextArea|Select)/i;
const OF_AN_ELEMENT = /^(ComponentProps(With(out)?Ref)?|\w*HTMLAttributes|HTMLProps)$/;

// Whether the props are those of an element or another component that shows
// what its tag holds, as `ComponentProps<"button">` says and that of "input"
// does not.
async function wrapsText(module: Module, type: Node | undefined, hops = 0): Promise<boolean> {
  if (!type || hops > MAX_HOPS) return false;
  const into = (node: Node | undefined) => wrapsText(module, node, hops + 1);
  const some = async (nodes: Node[]) => (await Promise.all(nodes.map(into))).includes(true);

  if (type.type === "TSIntersectionType") return some(listOf(type.types));
  if (type.type === "TSTypeAliasDeclaration") return into(typeOf(type));
  if (type.type === "TSInterfaceDeclaration") return some(listOf(type.extends));

  const named = type.type === "TSInterfaceHeritage" ? type.expression : type.typeName;
  const name = lastName(named);
  const [first] = typeArguments(type);
  if (name === undefined) return false;
  if (name === "PropsWithChildren") return true;
  if (AROUND.includes(name)) return into(first);

  if (OF_AN_ELEMENT.test(name)) {
    const query = first?.type === "TSTypeQuery" ? (first.exprName as Node) : undefined;
    const query0 = query?.type === "TSQualifiedName" ? query.left : query;
    const tag = isNode(first?.literal) ? literalOf(first.literal) : lastName(query0);
    const element = lastName(first?.typeName)?.replace(/^HTML/, "");
    return ![name, String(tag ?? ""), element ?? ""].some((one) => HOLDS_NOTHING.test(one));
  }

  // A package names the props of one element so, as in `PartProps<"input">`.
  const part = isNode(first?.literal) ? literalOf(first.literal) : null;
  if (HOLDS_NOTHING.test(String(part))) return false;

  const found = nameOf(named) === undefined ? undefined : await find(module, name);
  return found ? wrapsText(found.module, found.node, hops + 1) : false;
}

const destructures = (pattern: Node | undefined, name: string) =>
  listOf(pattern?.properties).some((property) => keyOf(property) === name);

const isDefaulted = (pattern: Node | undefined, name: string) =>
  listOf(pattern?.properties).some(
    (property) =>
      keyOf(property) === name &&
      isNode(property.value) &&
      property.value.type === "AssignmentPattern",
  );

// What a new tag of a component states so that it draws: a value for each prop
// its types require, whether it shows text, and the required props with no
// value lienzo can make up.
export type Start = {
  props: { name: string; value: Literal | { code: string } }[];
  text: boolean;
  missing: string[];
};

const LINKS = ["href", "to", "url"];

function worded(name: string): string {
  const words = name.replace(/([a-z\d])([A-Z])/g, "$1 $2").toLowerCase();

  return words.charAt(0).toUpperCase() + words.slice(1);
}

function startValue({ name, kind, code }: Typed): Literal | { code: string } | undefined {
  if (kind === null) return code === undefined ? undefined : { code };
  if (Array.isArray(kind)) return kind[0];
  if (kind === "number") return 0;
  if (kind === "boolean") return false;

  return LINKS.includes(name) ? "#" : worded(name);
}

export async function startOf(found: Found): Promise<Start> {
  const { module } = found;
  const signature = signatureIn(found);
  const { type, pattern, defaults } = signature;
  const props = await typedOf(module, signature);
  const body = module.single ? module.single.body : "children";
  const children = body === undefined ? undefined : props.get(body);
  if (body !== undefined) props.delete(body);

  const start: Start = { props: [], text: false, missing: [] };
  for (const prop of props.values()) {
    if (!prop.required || isDefaulted(pattern, prop.name)) continue;
    if (entryOf(defaults, prop.name)) continue;

    const value = startValue(prop);
    if (value === undefined) start.missing.push(prop.name);
    else start.props.push({ name: prop.name, value });
  }

  if (module.single) {
    start.text = module.single.text;
  } else if (children) {
    start.text = children.kind === "string" || children.code === "null";
    if (children.required && !start.text) start.missing.push("children");
  } else {
    start.text = destructures(pattern, "children") || (await wrapsText(module, type));
  }

  return start;
}

const drawsJsx = (node: Node) => {
  let found = false;
  walk(node, ({ type }) => (found ||= type === "JSXElement" || type === "JSXFragment"));

  return found;
};

// Whether a type is what a component returns. A compiler writes the one it
// inferred as `import("react").JSX.Element`.
function isDrawn(type: Node | undefined): boolean {
  if (type?.type === "TSUnionType") return listOf(type.types).some(isDrawn);

  return DRAWN.includes(lastName(type?.typeName ?? type?.qualifier) ?? "");
}

// Whether the types of a package declare a component: a function that returns
// what a page draws, or a constant of a type such as `FC`.
function declaresComponent(node: Node): boolean {
  const type = node.type === "VariableDeclarator" ? innerType(typeOf(node.id)) : node;
  if (!type) return false;
  if (COMPONENT_TYPES.includes(lastName(type.typeName) ?? "")) return true;

  return (
    ["TSDeclareFunction", "TSFunctionType"].includes(type.type) &&
    isDrawn(innerType(isNode(type.returnType) ? type.returnType : undefined))
  );
}

// A function, a class or a `memo` or `forwardRef` call, with JSX in it, or the
// declaration of one.
export function isComponent(node: Node): boolean {
  if (declaresComponent(node)) return true;

  const value = unwrapped(
    node.type === "VariableDeclarator" && isNode(node.init) ? node.init : node,
  );
  const wraps = value.type === "CallExpression" && WRAPPERS.includes(lastName(value.callee) ?? "");
  const isClass = value.type === "ClassDeclaration" || value.type === "ClassExpression";

  return (wraps || isClass || FUNCTIONS.includes(value.type)) && drawsJsx(value);
}

// A component a file declares and exports. `exported` is the name it exports it
// under, or "default".
export type Exported = { name: string; exported: string; node: Node };

export const PASCAL = /^[A-Z][\w$]*$/;

// A file named `index` goes by its folder.
export function pascal(file: string): string {
  const [last = "", folder] = file.split("/").reverse();
  const base = last.startsWith("index.") && folder ? folder : last.replace(/\..*$/, "");

  return base.replace(/(?:^|[^A-Za-z\d]+)([A-Za-z\d])/g, (_, first: string) => first.toUpperCase());
}

export function componentsIn(module: Module): Exported[] {
  if (module.single) {
    return [{ name: pascal(module.file), exported: "default", node: module.program }];
  }
  const found: Exported[] = [];
  const add = (name: string | undefined, exported: string, node: Node | undefined) => {
    if (name && PASCAL.test(name) && node && isComponent(node))
      found.push({ name, exported, node });
  };

  for (const statement of listOf(module.program.body)) {
    if (statement.type === "ExportDefaultDeclaration") {
      const node = statement.declaration as Node;
      const local = nameOf(node);
      if (local) add(local, "default", declared(module, local));
      else add(nameOf(node.id) ?? pascal(module.file), "default", node);
    }
    if (statement.type !== "ExportNamedDeclaration" || statement.source) continue;

    for (const specifier of listOf(statement.specifiers)) {
      const local = nameOf(specifier.local);
      const exported = nameOf(specifier.exported);
      if (!local || !exported) continue;
      add(exported === "default" ? local : exported, exported, declared(module, local));
    }
    if (!isNode(statement.declaration)) continue;

    const { declaration } = statement;
    for (const node of [declaration, ...listOf(declaration.declarations)]) {
      const name = nameOf(node.id);
      if (name) add(name, name, node);
    }
  }

  return found;
}
