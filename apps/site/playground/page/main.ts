// A page of the project inside a frame of the canvas.
import "@fontsource-variable/instrument-sans";
import "@fontsource/shippori-mincho/latin-500.css";
import "@fontsource/shippori-mincho/latin-ext-500.css";
import { createElement, type FunctionComponent } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { showing, showVersion } from "../../../../packages/lienzo/src/bridge/version.ts";
import type { Playground } from "../api.ts";
import type { Build } from "../server/build.ts";
import { modulesOf } from "./modules.ts";
import { followLinks, goToPlace, openAddress, versionIn } from "./address.ts";
import "./page.css";

const APP = "src/App.tsx";

function styleElement(mark: string): HTMLStyleElement {
  const style = document.createElement("style");
  style.setAttribute(mark, "");
  document.head.append(style);

  return style;
}

const version = versionIn(location.href);

openAddress();
followLinks();

const styles = styleElement("data-styles");
const overrides = styleElement("data-lienzo-overrides");
const root = createRoot(document.getElementById("root")!);

let revision = 0;

function draw(build: Build) {
  const App = modulesOf(build).load(APP).App as FunctionComponent<{ revision: number }>;

  if (styles.textContent !== build.css) styles.textContent = build.css;
  overrides.textContent = build.overrides;
  revision += 1;
  flushSync(() => root.render(createElement(App, { revision })));
  if (version) showVersion(showing(version));
  goToPlace();
}

const { playground } = parent as unknown as { playground: Playground };
playground.shareWheel(window);
playground.follow(draw, window);
void document.fonts.ready.then(goToPlace);

// The bridge shows the versions a canvas asks for. A page opened on one has no
// canvas to ask.
if (!version) await import("../../../../packages/lienzo/src/bridge/page.ts");
