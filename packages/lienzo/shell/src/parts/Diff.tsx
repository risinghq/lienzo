import { For } from "solid-js";

function tone(line: string): string {
  if (line.startsWith("+")) return "bg-added/10 text-added";
  if (line.startsWith("-")) return "bg-removed/10 text-removed";
  if (line.startsWith("@@")) return "text-muted";

  return "";
}

// The lines from the first hunk on, after those that name the file.
function bodyOf(diff: string): string[] {
  const lines = diff.trimEnd().split("\n");
  const start = lines.findIndex((line) => line.startsWith("@@"));

  return start < 0 ? [] : lines.slice(start);
}

// Without the indent that all its lines share, which a narrow panel has no
// room for. The sign before each line stays.
function linesOf(diff: string): string[] {
  const lines = bodyOf(diff);
  const code = lines.filter((line) => /^[ +-]\s*\S/.test(line));
  const shared = Math.min(...code.map((line) => line.slice(1).search(/\S/)));

  return lines.map((line) => (/^[ +-]/.test(line) ? line[0]! + line.slice(1 + shared) : line));
}

export function Diff(props: { diff: string }) {
  return (
    <pre class="font-mono text-small wrap-break-word whitespace-pre-wrap">
      <For each={linesOf(props.diff)}>
        {(line) => <div class={`px-3 ${tone(line)}`}>{line || " "}</div>}
      </For>
    </pre>
  );
}
