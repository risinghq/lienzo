import { renderToString } from "solid-js/web";
import { App } from "./App.tsx";

export function render(stylesheet: string): string {
  const body = renderToString(() => <App />);

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><link rel="stylesheet" href="${stylesheet}"></head><body>${body}</body></html>`;
}
