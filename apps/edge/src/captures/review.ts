import { checkOf, compare } from "@risinghq/lienzo/capture/compare";
import type { Manifest } from "@risinghq/lienzo/capture/store";

const escape = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

function figure(label: string, hash: string | undefined): string {
  const body = hash ? `<img src="/blobs/${hash}" alt="${label}">` : "<p>none</p>";
  return `<figure><figcaption>${label}</figcaption>${body}</figure>`;
}

// Two stacked images blended with `difference`: identical pixels turn black,
// changed pixels stay lit. The browser computes it, so the Worker decodes no PNG.
function difference(base: string, head: string): string {
  return `<figure><figcaption>difference</figcaption><span class="diff"><img src="/blobs/${base}" alt="before"><img src="/blobs/${head}" alt="after"></span></figure>`;
}

function section(key: string, state: string, base?: string, head?: string): string {
  const diff = base && head ? difference(base, head) : "";
  return `<section><h2>${escape(key)} <small>${state}</small></h2><div>${figure("before", base)}${figure("after", head)}${diff}</div></section>`;
}

// The page of what a head capture changed against a base capture, or the
// reason the two cannot be compared.
export function reviewPage(base: Manifest, head: Manifest): string | { refused: string } {
  const comparison = compare(base, head);
  if ("refused" in comparison) return comparison;

  const parts = [
    ...comparison.changed.map((k) =>
      section(k, "changed", base.frames[k]!.png, head.frames[k]!.png),
    ),
    ...comparison.added.map((k) => section(k, "added", undefined, head.frames[k]!.png)),
    ...comparison.removed.map((k) => section(k, "removed", base.frames[k]!.png)),
  ];
  const { title, summary } = checkOf(comparison);

  return `<!doctype html><meta charset="utf-8"><title>${escape(title)}</title><style>body{font:14px system-ui;margin:2rem}div{display:flex;gap:1rem;align-items:flex-start}img{max-width:30vw;border:1px solid #ccc}.diff{display:grid;background:#000}.diff img{grid-area:1/1;border:0}.diff img+img{mix-blend-mode:difference}</style><h1>${escape(title)}</h1><p>${escape(summary)}</p>${parts.join("")}`;
}
