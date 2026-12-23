import { expect, test } from "bun:test";
import { choicesOf, pageTheme } from "../shell/src/tokens/themes.ts";

const system = "@media (prefers-color-scheme: dark)";

test("a project's ways to write one theme are one choice", () => {
  const themes = [
    `${system} :root:not([data-theme="light"])`,
    `:root[data-theme="dark"]`,
    `:root[data-contrast="high"]`,
  ];

  expect(choicesOf(themes)).toEqual(["light", "dark", "contrast high"]);
  expect(pageTheme("dark", themes)).toEqual({
    name: "dark",
    scheme: "dark",
    attributes: { "data-theme": "dark" },
    classes: {},
  });
  expect(pageTheme("light", themes).attributes).toEqual({ "data-theme": "light" });
  expect(pageTheme("contrast high", themes)).toEqual({
    name: "contrast high",
    attributes: { "data-contrast": "high" },
    classes: {},
  });
});

test("light takes off what dark puts on", () => {
  const themes = [".dark, .dark-theme", "@media not print [data-dark-mode]"];

  expect(pageTheme("dark", themes)).toMatchObject({
    classes: { dark: true },
    attributes: { "data-dark-mode": "" },
  });
  expect(pageTheme("light", themes)).toMatchObject({
    classes: { dark: false },
    attributes: { "data-dark-mode": null },
  });
});
