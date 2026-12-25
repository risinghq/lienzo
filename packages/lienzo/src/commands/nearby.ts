import path from "node:path";
import { sourceFiles } from "../project/files.ts";
import type { Project } from "../project/project.ts";
import type { Excerpt, Nearby } from "../protocol.ts";
import { around, joined, textOf, type NamedClass, type Range } from "../source/around.ts";
import { holdsCss } from "../source/blocks.ts";
import { TEMPLATES } from "../source/language.ts";
import { parseLocation } from "../source/location.ts";
import { ruleLines, type RuleLines } from "../source/rules.ts";
import { read } from "./file.ts";
import { declared } from "./token.ts";

// What fits in a prompt without slowing the agent that reads it.
const MOST_SOURCE_LINES = 200;
const MOST_RULE_LINES = 240;
const MOST_USES = 10;
const MOST_TOKENS = 80;
const LONGEST_USE = 160;
const LONGEST_VALUE = 100;

type Sheet = { file: string; source: string };

const count = ({ first, last }: Range) => last - first + 1;

const excerpt = ({ file, source }: Sheet, range: Range): Excerpt => ({
  file,
  line: range.first,
  text: textOf(source, range),
});

// The ranges of each file, and the classes the elements at `places` lead to.
async function sourceAround(project: Project, places: string[]) {
  const files = new Map<string, { source: string; ranges: Range[] }>();
  const own: NamedClass[] = [];
  const classes: NamedClass[] = [];
  let lines = 0;

  for (const at of places) {
    const location = parseLocation(at);
    const { source } = await read(project, location.file);
    const found = around(source, location);
    if (!found.ok || !found.range) continue;

    lines += count(found.range);
    if (lines > MOST_SOURCE_LINES && files.size > 0) break;

    const { ranges } = files.get(location.file) ?? { ranges: [] };
    files.set(location.file, { source, ranges: joined([...ranges, found.range]) });
    own.push(...found.own);
    classes.push(...found.classes);
  }

  return { files, own, classes };
}

async function sheetsOf(project: Project, templates: string[]): Promise<Sheet[]> {
  const files = await sourceFiles(project.root, ".css");
  const components = templates.filter((file) => holdsCss(file).ok);

  return Promise.all(
    [...components, ...files].map(async (file) => ({
      file,
      source: (await read(project, file)).source,
    })),
  );
}

const isModule = (file: string) => file.endsWith(".module.css");

// Whether a class of the source can be a class of the stylesheet.
const reaches = ({ sheet }: NamedClass, file: string) =>
  sheet === undefined ? !isModule(file) : sheet === file;

type Ranked = RuleLines & { sheet: Sheet; rank: number };

// The rules that name one of the classes, those of the first classes first.
function rulesOf(sheets: Sheet[], classes: NamedClass[]): Ranked[] {
  const found: Ranked[] = [];

  for (const sheet of sheets) {
    const ranks = new Map<string, number>();
    classes.forEach((named, rank) => {
      const isNew = reaches(named, sheet.file) && !ranks.has(named.name);
      if (isNew && sheet.source.includes(`.${named.name}`)) ranks.set(named.name, rank);
    });
    if (ranks.size === 0) continue;

    for (const rule of ruleLines(sheet.file, sheet.source)) {
      const rank = Math.min(...rule.classes.map((name) => ranks.get(name) ?? Infinity));
      if (rank < Infinity) found.push({ ...rule, sheet, rank });
    }
  }

  return found.sort((a, b) => a.rank - b.rank);
}

function thatFit(rules: Ranked[]): Ranked[] {
  let left = MOST_RULE_LINES;

  return rules.filter((rule) => {
    if (count(rule) > left) return false;
    left -= count(rule);

    return true;
  });
}

function ruleExcerpts(rules: Ranked[]): Excerpt[] {
  const groups = Map.groupBy(rules, ({ sheet, condition }) => `${sheet.file}\0${condition}`);

  return [...groups.values()].flatMap((group) => {
    const { sheet, condition } = group[0]!;

    return joined(group).map((range) => ({
      ...excerpt(sheet, range),
      ...(condition && { condition }),
    }));
  });
}

// The lines outside `shown` that name a class of the elements themselves, so
// that a change to its rule is known to reach them.
async function usesOf(
  project: Project,
  classes: NamedClass[],
  shown: Map<string, { ranges: Range[] }>,
): Promise<string[]> {
  if (classes.length === 0) return [];

  const names = classes.map(({ name }) => RegExp.escape(name)).join("|");
  const word = new RegExp(`(?<![\\w-])(?:${names})(?![\\w-])`);
  const sheets = classes.map(({ sheet }) => sheet && path.posix.basename(sheet));
  const uses: string[] = [];

  for (const file of await sourceFiles(project.root, ...TEMPLATES)) {
    const { source } = await read(project, file);
    if (!sheets.some((sheet) => sheet === undefined || source.includes(sheet))) continue;

    const ranges = shown.get(file)?.ranges ?? [];
    for (const [index, text] of source.split("\n").entries()) {
      const line = index + 1;
      if (!word.test(text)) continue;
      if (ranges.some(({ first, last }) => line >= first && line <= last)) continue;

      uses.push(`${file}:${line}: ${text.trim().slice(0, LONGEST_USE)}`);
      if (uses.length === MOST_USES) return uses;
    }
  }

  return uses;
}

const VARIABLE = /var\(\s*(--[\w-]+)/g;

const variablesIn = (css: string) => [...css.matchAll(VARIABLE)].map(([, name]) => name!);

// The tokens the rules read, then those the stylesheets read most.
async function tokensOf(project: Project, sheets: Sheet[], rules: Excerpt[]) {
  const read = new Set(rules.flatMap(({ text }) => variablesIn(text)));
  const counts = new Map<string, number>();
  for (const name of sheets.flatMap(({ source }) => variablesIn(source))) {
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }

  const values = new Map<string, string>();
  for (const { name, value, theme } of await declared(project)) {
    if (theme === undefined && value.length <= LONGEST_VALUE) values.set(name, value);
  }

  const weight = (name: string) => (read.has(name) ? Infinity : (counts.get(name) ?? 0));
  const names = [...values.keys()].sort((a, b) =>
    weight(a) === weight(b) ? 0 : weight(b) - weight(a),
  );

  return Object.fromEntries(names.slice(0, MOST_TOKENS).map((name) => [name, values.get(name)!]));
}

// What an agent looks up before it changes the elements at `places`.
export async function nearbyOf(project: Project, places: string[]): Promise<Nearby> {
  const { files, own, classes } = await sourceAround(project, places);
  const sheets = await sheetsOf(project, [...files.keys()]);
  const ranked = rulesOf(sheets, classes);
  const rules = ruleExcerpts(thatFit(ranked));

  // A utility class has no rule in the project, and a line for each use of it
  // says nothing.
  const styled = new Set(ranked.flatMap((rule) => rule.classes));
  const uses = await usesOf(
    project,
    own.filter(({ name }) => styled.has(name)),
    files,
  );

  return {
    source: [...files].flatMap(([file, { source, ranges }]) =>
      ranges.map((range) => excerpt({ file, source }, range)),
    ),
    rules,
    uses,
    tokens: await tokensOf(project, sheets, rules),
  };
}
