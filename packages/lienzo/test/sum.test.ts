import { expect, test } from "bun:test";
import { worked } from "../shell/src/parts/sum.ts";

test("a sum typed over one amount becomes its result, in that amount's unit", () => {
  const cases: [draft: string, current: string, result: string][] = [
    ["120*2", "120px", "240px"],
    ["16px + 4", "16px", "20px"],
    ["4px-2px", "4px", "2px"],
    ["(8 + 4) * 2", "8px", "24px"],
    ["10 - 2 - 3", "10px", "5px"],
    ["100%/3", "auto", "100%/3"],
    ["100%/3", "100%", "33.3333%"],
    ["1.5rem*2", "24px", "3rem"],
    ["-4*2", "4px", "-8px"],
    ["400+100", "400", "500"],
  ];

  for (const [draft, current, result] of cases) {
    expect({ draft, current, result: worked(draft, current) }).toEqual({ draft, current, result });
  }
});

test("a value CSS may read as it stands is written as typed", () => {
  const cases: [draft: string, current: string][] = [
    ["", "8px"],
    ["240", "120px"],
    ["-4px", "8px"],
    ["4px -2px", "8px"],
    ["8px / 4px", "8px"],
    ["1/3", "1"],
    ["16 / 9", "1"],
    ["calc(100% - 8px)", "8px"],
    ["100% - 8px", "8px"],
    ["var(--space-2)", "8px"],
    ["8px*", "8px"],
    ["8/0", "8px"],
    ["1px solid red", "8px"],
    ["2*2", "auto"],
  ];

  for (const [draft, current] of cases) {
    expect({ draft, result: worked(draft, current) }).toEqual({ draft, result: draft });
  }
});
