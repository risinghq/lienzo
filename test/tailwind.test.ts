import { expect, test } from "bun:test";
import { withClass, withoutClass } from "../src/source/tailwind.ts";

test("a class replaces the one it overrides, in place", () => {
  expect(withClass("rounded p-2 text-white", "p-8")).toBe("rounded p-8 text-white");
});

test("a variant is a different slot", () => {
  expect(withClass("p-2 md:p-3", "md:p-8")).toBe("p-2 md:p-8");
  expect(withClass("p-2", "md:p-8")).toBe("p-2 md:p-8");
});

test("a shorthand replaces every longhand it covers", () => {
  expect(withClass("px-2 flex py-4", "p-8")).toBe("p-8 flex");
});

test("a class already present is not repeated", () => {
  expect(withClass("flex gap-2", "flex")).toBe("flex gap-2");
});

test("an unrelated class goes last", () => {
  expect(withClass("flex", "gap-2")).toBe("flex gap-2");
  expect(withClass("", "gap-2")).toBe("gap-2");
});

test("removing a class leaves the rest", () => {
  expect(withoutClass("flex  gap-2 p-2", "gap-2")).toBe("flex p-2");
});
