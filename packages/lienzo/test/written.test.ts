import { expect, test } from "bun:test";
import { writtenRule } from "../shell/src/state/written.ts";

const rule = (selector: string, condition = "") => ({
  file: "src/site.css",
  line: 1,
  selector,
  condition,
  declarations: [],
  breakpoints: [],
});

test("a style field writes the rule that wins on every screen, at rest", () => {
  const cases: [why: string, rules: ReturnType<typeof rule>[], written: string | undefined][] = [
    ["the later of two as specific", [rule(".card"), rule(".wide")], ".wide"],
    ["not a later, weaker one", [rule(".brand"), rule("a")], ".brand"],
    ["not one for the pointer over it", [rule(".cta"), rule(".cta:hover")], ".cta"],
    ["not one under a condition", [rule("a"), rule(".cta", "@media print")], "a"],
    ["a list counts as its weakest part", [rule(".cta"), rule("a, #menu")], ".cta"],
    ["none when only a state sets it", [rule("a:focus-visible")], undefined],
    ["none without a rule", [], undefined],
  ];

  for (const [why, rules, written] of cases) {
    expect({ why, written: writtenRule(rules)?.selector }).toEqual({ why, written });
  }
});
