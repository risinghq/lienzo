import { stripVTControlCharacters } from "node:util";

// A server writes one error in several pieces, close together.
const QUIET_MS = 100;

const LONGEST = 4_000;

const IS_ERROR = /\b\w*Error\b|\berror\b|⨯|✘/i;

// Next and Vite repeat here what went wrong in a page, and the page says it itself.
const FROM_PAGE = /^\s*\[(browser|console\.\w+|Unhandled error|Unhandled rejection)\]/;

// The time a server puts before a message would make each repeat a new one.
const CLOCK = /^\s*\[?\d{1,2}:\d{2}:\d{2}(?:[.,]\d+)?(?:\s?[AP]M)?\]?\s*/gim;

const plain = (text: string) => stripVTControlCharacters(text).replace(CLOCK, "").trim();

// The message of a line of a server that logs in JSON, as Astro does for an agent.
function messageOf(line: string): string | undefined {
  if (!line.startsWith("{")) return undefined;

  try {
    const { message } = JSON.parse(line) as { message?: unknown };
    return typeof message === "string" ? message : undefined;
  } catch {
    return undefined;
  }
}

// The errors in what a server wrote at one time: each message it logged in
// JSON, and the rest as one.
function errorsIn(written: string): string[] {
  const lines = written.split("\n");
  const messages = lines.map(messageOf);
  const rest = lines.filter((_, at) => messages[at] === undefined).join("\n");

  return [...messages.filter((message) => message !== undefined), rest]
    .map(plain)
    .filter((text) => IS_ERROR.test(text) && !FROM_PAGE.test(text));
}

// Passes a server's error output on to the terminal, and tells each error in
// it. `last` is the end of what it wrote, which says why a server that stopped
// did.
export function hearErrors(output: ReadableStream<Uint8Array>, tell: (error: string) => void) {
  const decoder = new TextDecoder();
  let group = "";
  let tail = "";
  let quiet: ReturnType<typeof setTimeout> | undefined;

  function endGroup() {
    const errors = errorsIn(group);
    group = "";
    errors.forEach(tell);
  }

  async function read() {
    for await (const chunk of output) {
      process.stderr.write(chunk);

      const text = decoder.decode(chunk, { stream: true });
      group = (group + text).slice(0, LONGEST);
      tail = (tail + text).slice(-LONGEST);
      clearTimeout(quiet);
      quiet = setTimeout(endGroup, QUIET_MS);
    }
  }

  return { ended: read(), last: () => plain(tail) };
}
