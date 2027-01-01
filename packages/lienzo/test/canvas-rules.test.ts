// Stylesheet rules: the inspector reads the rule that styles an element,
// writes it under the condition that holds, and keeps what is typed in a
// field while the stylesheet moves.
import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import path from "node:path";
import type { Page } from "playwright-core";
import { API, FILES_CHANGED } from "../src/protocol.ts";
import {
  bind,
  clearSelection,
  framesShow,
  inspector,
  openCanvas,
  phone,
  reload,
  save,
  sourceBecomes,
  start,
  tree,
  until,
  type Canvas,
} from "./canvas.ts";

let canvas: Canvas;
let root: string;
let page: Page;

beforeAll(async () => {
  canvas = await openCanvas("react");
  ({ root, page } = canvas);
  bind(canvas);
}, 60_000);

afterAll(() => canvas?.close(), 60_000);

afterEach(async () => {
  await clearSelection();
  expect(tree()).toEqual({ head: start, status: "" });
});

test("a CSS module rule edited in the inspector lands in the stylesheet and in the frame", async () => {
  const stylesheet = () => Bun.file(path.join(root, "src/card.module.css")).text();
  const styled = (property: "color" | "marginTop", value: string) =>
    framesShow("#module", property, value);

  await phone().locator("#module").click();
  await inspector().getByText("src/card.module.css").waitFor();
  const named = inspector().getByText(".card", { exact: true });
  expect(await named.and(page.locator("[data-writes]")).count()).toBe(1);
  expect(await named.and(page.locator(":not([data-writes])")).count()).toBe(1);

  const original = await stylesheet();
  const field = inspector().locator("input[name=color]");
  expect(await field.inputValue()).toBe("#0f172a");
  await field.fill("");
  await field.pressSequentially("#ff0000");
  expect(await stylesheet()).toBe(original);
  await field.blur();

  await styled("color", "rgb(255, 0, 0)");
  expect(await stylesheet()).toBe(original.replace("color: #0f172a;", "color: #ff0000;"));

  // One undo returns the original value: typing wrote no partial value.
  await page.getByRole("button", { name: "Undo" }).click();
  await styled("color", "rgb(15, 23, 42)");
  expect(await stylesheet()).toBe(original);
  await page.getByRole("button", { name: "Redo" }).click();
  await styled("color", "rgb(255, 0, 0)");

  const add = inspector().locator("input[name=declaration]");
  await add.fill("margin-top: 12px;");
  await add.press("Enter");

  await styled("marginTop", "12px");
  expect(await stylesheet()).toBe(
    original.replace("color: #0f172a;", "color: #ff0000;\n  margin-top: 12px;"),
  );
  expect(await add.inputValue()).toBe("");

  // Two writes in quick succession: the frame shows the second.
  await page.getByRole("button", { name: "Undo" }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await styled("color", "rgb(15, 23, 42)");
  expect(await stylesheet()).toBe(original);
}, 60_000);

test("a declaration being typed survives a read that changes its rule", async () => {
  const file = path.join(root, "src/card.module.css");
  const original = await Bun.file(file).text();
  const colorShows = (value: string) =>
    page.waitForFunction(
      (value) =>
        document.querySelector<HTMLInputElement>("[data-inspector] input[name=color]")?.value ===
        value,
      value,
    );

  await phone().locator("#module").click();
  await colorShows("#0f172a");
  const add = inspector().locator("input[name=declaration]");
  await add.fill("gap: 4px");

  await save(file, original.replace("color: #0f172a;", "color: #00ff00;"));
  await colorShows("#00ff00");
  expect(await add.inputValue()).toBe("gap: 4px");

  await add.fill("");
  await save(file, original);
  await colorShows("#0f172a");
}, 60_000);

// Writing a file's own text again gets no hot update, since the page already
// holds that stylesheet, so only the dev server can tell the canvas.
test("the dev server tells the canvas when a file a command read is written", async () => {
  const file = path.join(root, "src/card.module.css");
  await phone().locator("#module").click();
  await inspector().locator("input[name=color]").waitFor();

  type Listening = typeof globalThis & { heard?: Promise<void> };
  await page.evaluate(
    ({ events, name }) =>
      new Promise<void>((opened) => {
        const stream = new EventSource(events);
        stream.onopen = () => opened();
        (globalThis as Listening).heard = new Promise((heard) =>
          stream.addEventListener(name, () => {
            stream.close();
            heard();
          }),
        );
      }),
    { events: `${API}events`, name: FILES_CHANGED },
  );

  await save(file, await Bun.file(file).text());
  await page.evaluate(() => (globalThis as Listening).heard);
}, 60_000);

// The fixture's `.narrow` has a rule in `@media (max-width: 640px)`, which
// holds in the phone frame and not in the wide one.
test("in the phone frame, a style field writes the CSS module rule its @media holds", async () => {
  const stylesheet = () => Bun.file(path.join(root, "src/card.module.css")).text();
  // Every frame swaps the module's stylesheet on an update, and reads 0px in
  // between, so a frame is read only once each shows its padding.
  const padded = (phone: string, wide: string) => framesShow("#narrow", "paddingTop", phone, wide);
  const original = await stylesheet();

  await phone().locator("#narrow").click();
  await inspector().locator("[data-condition]", { hasText: "@media (max-width: 640px)" }).waitFor();
  const narrow = inspector().getByRole("radio", {
    name: "Only with @media (max-width: 640px)",
  });
  expect(await narrow.getAttribute("aria-checked")).toBe("true");

  const field = inspector().locator("input[name=style-padding-top]");
  expect(await field.inputValue()).toBe("2px");
  await field.fill("6px");
  await field.blur();

  await padded("6px", "4px");
  await sourceBecomes(original.replace("padding-top: 2px", "padding-top: 6px"), stylesheet);

  await inspector().getByRole("radio", { name: "All screens" }).click();
  await field.fill("10px");
  await field.blur();

  await padded("6px", "10px");
  await sourceBecomes(
    original
      .replace("padding-top: 2px", "padding-top: 6px")
      .replace("padding-top: 4px", "padding-top: 10px"),
    stylesheet,
  );

  await page.getByRole("button", { name: "Undo" }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await padded("2px", "4px");
  expect(await stylesheet()).toBe(original);
}, 60_000);

test("in the wide frame, a style field opens an @media block for a rule that has none", async () => {
  const stylesheet = () => Bun.file(path.join(root, "src/card.module.css")).text();
  const padded = (phone: string, wide: string) => framesShow("#module", "paddingTop", phone, wide);
  const checked = (name: string) =>
    inspector().getByRole("radio", { name, checked: true }).waitFor();
  const original = await stylesheet();

  await page.frameLocator("iframe").nth(1).locator("#module").click();
  await checked("All screens");
  await inspector().getByRole("radio", { name: "From 1280 px" }).click();

  const field = inspector().locator("input[name=style-padding-top]");
  await field.fill("12px");
  await field.blur();

  await padded("4px", "12px");
  await checked("Only with @media (min-width: 1280px)");
  await field.fill("14px");
  await field.blur();

  await padded("4px", "14px");
  await sourceBecomes(
    original.replace(
      "\n}\n\n.narrow",
      "\n}\n\n@media (min-width: 1280px) {\n  .card {\n    padding-top: 14px;\n    padding-bottom: 14px;\n  }\n}\n\n.narrow",
    ),
    stylesheet,
  );

  await page.getByRole("button", { name: "Undo" }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await padded("4px", "4px");
  expect(await stylesheet()).toBe(original);
}, 60_000);

// `#plain` is about 390px wide in the phone frame and 1280px in the wide one.
test("a rule under @container shows and is written where its container matches", async () => {
  const file = path.join(root, "src/plain.css");
  const original = await Bun.file(file).text();
  const start = `${original}
body {
  container: page / inline-size;
}

@container page (width > 900px) {
  #plain {
    word-spacing: 3px;
  }

  @supports (display: grid) {
    @container (width < 200px) {
      #plain {
        word-spacing: 9px;
      }
    }
  }
}

@container page (width < 600px) {
  #plain {
    word-spacing: 1px;
  }
}
`;
  const conditions = inspector().locator("[data-condition]");
  const shows = (condition: string) => conditions.getByText(condition, { exact: true }).waitFor();

  try {
    await save(file, start);
    await framesShow("#plain", "wordSpacing", "1px", "3px");

    await phone().locator("#plain").click();
    await shows("@container page (width < 600px)");
    expect(await conditions.count()).toBe(1);

    await page.frameLocator("iframe").nth(1).locator("#plain").click();
    await shows("@container page (width > 900px)");
    expect(await conditions.count()).toBe(1);

    const field = inspector().locator("input[name=word-spacing]");
    await field.fill("5px");
    await field.blur();
    await framesShow("#plain", "wordSpacing", "1px", "5px");
    expect(await Bun.file(file).text()).toBe(start.replace("3px", "5px"));

    await page.getByRole("button", { name: "Undo" }).click();
    await framesShow("#plain", "wordSpacing", "1px", "3px");
  } finally {
    await save(file, original);
  }
  await reload();
}, 60_000);

// A hot update swaps a module's stylesheet. An element selected while its
// sheet is out shows that sheet's rules once the sheet is back.
test("the inspector shows a rule whose stylesheet arrives after the selection", async () => {
  const sheet = 'style[data-vite-dev-id$="card.module.css"]';
  await phone()
    .locator(sheet)
    .evaluate((style) => {
      (window as unknown as { held: Element }).held = style;
      style.remove();
    });

  await phone().locator("#narrow").click();
  await inspector().locator("input[name=style-padding-top]").waitFor();
  expect(await inspector().locator("[data-condition]").count()).toBe(0);

  await phone()
    .locator("head")
    .evaluate((head) => head.append((window as unknown as { held: Element }).held));
  await inspector().locator("[data-condition]", { hasText: "@media (max-width: 640px)" }).waitFor();
  await inspector().getByRole("radio", { name: "All screens" }).waitFor();
}, 60_000);

test("a plain stylesheet's rule that no class names is found in the page and written", async () => {
  const stylesheet = () => Bun.file(path.join(root, "src/plain.css")).text();

  await phone().locator("#plain").click();
  await inspector().getByText("src/plain.css").waitFor();
  expect(await inspector().getByText("main > #plain", { exact: true }).count()).toBe(1);

  // The rule's own section: in a Tailwind project the style fields write a class.
  const add = inspector().locator("input[name=declaration]");
  await add.fill("margin-top: 6px;");
  await add.press("Enter");

  await framesShow("#plain", "marginTop", "6px");
  expect(await stylesheet()).toBe(
    "main > #plain {\n  letter-spacing: 1px;\n  margin-top: 6px;\n}\n",
  );

  await page.getByRole("button", { name: "Undo" }).click();
  await framesShow("#plain", "marginTop", "0px");
  expect(await stylesheet()).toBe("main > #plain {\n  letter-spacing: 1px;\n}\n");
}, 60_000);

test("the rules of a drawn ::before are listed and written", async () => {
  const file = path.join(root, "src/plain.css");
  const text = () => Bun.file(file).text();
  const original = await text();
  const start = `${original}
body {
  container: page / inline-size;
}
#plain:before,
#plain::after {
  content: "*";
  opacity: 0.5;
}
#plain::after {
  content: none;
  opacity: 0.6;
}
@container page (width < 600px) {
  #plain::before {
    opacity: 0.7;
  }
}
@container page (width > 900px) {
  #plain::before {
    opacity: 0.8;
  }
}
`;
  const opacity = () =>
    phone()
      .locator("#plain")
      .evaluate((node) => getComputedStyle(node, "::before").opacity);
  const fields = inspector().locator("input[name=opacity]");

  try {
    await save(file, start);
    await until(async () => (await opacity()) === "0.7");

    await phone().locator("#plain").click();
    await inspector().getByText("#plain::before", { exact: true }).waitFor();
    // Not the rule of `::after`, which draws nothing, nor the wide frame's.
    expect(
      await fields.evaluateAll((all) => all.map((one) => (one as HTMLInputElement).value)),
    ).toEqual(["0.5", "0.7"]);

    await fields.last().fill("0.9");
    await fields.last().blur();
    await until(async () => (await opacity()) === "0.9");
    expect(await text()).toBe(start.replace("0.7", "0.9"));

    await page.getByRole("button", { name: "Undo" }).click();
    await until(async () => (await opacity()) === "0.7");
  } finally {
    await save(file, original);
  }
  await reload();
}, 60_000);

// Chrome drops the rule with Firefox's pseudo-element, and states the last
// selector as `#plain:not([hidden="until-found"])`.
test("a rule is found past one the browser drops, under a selector it writes its own way", async () => {
  const file = path.join(root, "src/plain.css");
  const original = await Bun.file(file).text();
  const start = `${original}
@import url("data:text/css;base64,");
.track::-moz-range-thumb {
  color: red;
}
.quote:before {
  content: "} a { b;";
  background: url(data:image/gif;base64,R0lGODlhAQABAAAAACw=);
  &:hover {
    color: red;
  }
}
@media screen {
  .track::-moz-range-track {
    color: red;
  }
  /* The one { to find; */
  #plain:not([hidden=until-found]) {
    word-spacing: 3px;
  }
}
`;

  try {
    await save(file, start);
    await framesShow("#plain", "wordSpacing", "3px", "3px");

    await phone().locator("#plain").click();
    await inspector().getByText("#plain:not([hidden=until-found])", { exact: true }).waitFor();
  } finally {
    await save(file, original);
  }
  await reload();
}, 60_000);
