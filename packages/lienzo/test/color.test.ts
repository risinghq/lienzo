import { expect, test } from "bun:test";
import {
  changeColor,
  inSrgb,
  notationOf,
  readColor,
  writeColor,
  type Notation,
} from "../shell/src/parts/color.ts";

test("changing a colour keeps its notation, missing channels and alpha", () => {
  const cases: {
    name: string;
    input: string;
    notation: Notation;
    change: { alpha?: number; h?: number };
    output: string;
  }[] = [
    { name: "hex", input: "#336699", notation: "hex", change: { alpha: 0.5 }, output: "#33669980" },
    {
      name: "short hex with alpha",
      input: " #3698 ",
      notation: "hex",
      change: { alpha: 1 },
      output: "#336699",
    },
    {
      name: "hex alpha",
      input: "#33669980",
      notation: "hex",
      change: { alpha: 0.25 },
      output: "#33669940",
    },
    {
      name: "rgb",
      input: "rgb(12 34 56)",
      notation: "rgb",
      change: { alpha: 0.5 },
      output: "rgb(12 34 56 / 0.5)",
    },
    {
      name: "rgb spacing",
      input: "  rgb( 12\t34   56 /  25% ) ",
      notation: "rgb",
      change: { alpha: 1 },
      output: "rgb(12 34 56)",
    },
    {
      name: "rgb legacy",
      input: "rgba(12, 34, 56, .2)",
      notation: "rgb",
      change: { alpha: 0.5 },
      output: "rgb(12 34 56 / 0.5)",
    },
    {
      name: "rgb none",
      input: "rgb(none 34 56 / none)",
      notation: "rgb",
      change: { alpha: 0.5 },
      output: "rgb(none 34 56 / 0.5)",
    },
    {
      name: "hsl",
      input: "hsl(120 50% 25%)",
      notation: "hsl",
      change: { alpha: 0.5 },
      output: "hsl(120 50% 25% / 0.5)",
    },
    {
      name: "hsl spacing",
      input: " hsl( 120\n50%  25% / 20% ) ",
      notation: "hsl",
      change: { alpha: 1 },
      output: "hsl(120 50% 25%)",
    },
    {
      name: "hsl none",
      input: "hsl(none none 25% / none)",
      notation: "hsl",
      change: { alpha: 0.5 },
      output: "hsl(none none 25% / 0.5)",
    },
    {
      name: "oklch hue",
      input: "oklch(62% 0.12 230)",
      notation: "oklch",
      change: { h: 231 },
      output: "oklch(0.62 0.12 231)",
    },
    {
      name: "oklch spacing and alpha",
      input: "  oklch( 62%\t.12   230 / 20% )  ",
      notation: "oklch",
      change: { h: 231 },
      output: "oklch(0.62 0.12 231 / 0.2)",
    },
    {
      name: "oklch none",
      input: "oklch(none none none / .5)",
      notation: "oklch",
      change: { h: 231 },
      output: "oklch(none none 231 / 0.5)",
    },
    {
      name: "missing alpha is transparent",
      input: "oklch(.62 .12 230 / none)",
      notation: "oklch",
      change: { h: 231 },
      output: "oklch(0.62 0.12 231 / 0)",
    },
    {
      name: "oklch opaque alpha",
      input: "oklch(.62 .12 230 / .5)",
      notation: "oklch",
      change: { alpha: 1 },
      output: "oklch(0.62 0.12 230)",
    },
    {
      name: "outside sRGB",
      input: "oklch(.7 .4 30 / .5)",
      notation: "oklch",
      change: { h: 31 },
      output: "oklch(0.7 0.4 31 / 0.5)",
    },
  ];

  for (const { name, input, notation, change, output } of cases) {
    const parsed = readColor(input);
    expect(parsed, name).toBeDefined();
    expect(notationOf(input), name).toBe(notation);
    const changed = changeColor(parsed!, change);
    const written = writeColor(changed, notation);
    expect(written, name).toBe(output);
    expect(readColor(written), name).toBeDefined();
    if (name === "outside sRGB") expect(inSrgb(changed), name).toBe(false);
  }
});
