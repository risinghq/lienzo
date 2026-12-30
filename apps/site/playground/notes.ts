// Two notes on the studio's page, and the run an agent once made on the first.
// No model answers in the playground, so the run is played back.
import path from "path-browserify";
import { AGENTS_WORKING, type AgentWork } from "../../../packages/lienzo/src/protocol.ts";
import { readText } from "./server/files.ts";
import { ROOT } from "./server/project.ts";
import { call, locate, tell, writeAs } from "./server/server.ts";

const AGENT = "Claude";
const STUDIO = "src/pages/Studio.tsx";
const STEP_MS = 1_300;

const BAR = `                <div
                  className="w-full bg-blossom"`;
const COUNTED_BAR = `                <span className="tabular-nums">{printed}</span>
${BAR}`;

const pause = () => new Promise((resolve) => setTimeout(resolve, STEP_MS));

async function add(text: string, on: string) {
  await call({
    name: "note.add",
    params: {
      elements: JSON.stringify([{ at: locate(STUDIO, on), index: 0 }]),
      text,
      page: "/studio",
      width: "1280",
      height: "800",
    },
  });
}

export async function leaveNotes() {
  await add("Show how many were printed each day, above the bars.", "bg-ink p-7");
  await add("Can this open a form in place, not on a new page?", "<Button>Add an order");

  await call({ name: "note.take", params: { id: "2" } }, AGENT);
  await call(
    {
      name: "note.reply",
      params: {
        id: "2",
        text: "Yes. Should it ask for the paper size too, or keep the studio's default?",
      },
    },
    AGENT,
  );
}

export async function playRun(heard: (doing: string) => void = () => {}) {
  const works = (doing: string) => {
    tell(AGENTS_WORKING, [{ note: 1, agent: AGENT, doing }] satisfies AgentWork[]);
    heard(doing);
  };
  await call({ name: "note.take", params: { id: "1" } }, AGENT);

  works("Reading Studio.tsx");
  await pause();

  works("Editing Studio.tsx");
  await pause();
  const source = readText(path.join(ROOT, STUDIO));
  const counted = source.replace(BAR, COUNTED_BAR).replace("flex h-48", "flex h-56");
  writeAs(AGENT, "Add a count above each bar", STUDIO, counted);

  works("Looking at the page");
  await pause();

  tell(AGENTS_WORKING, []);
  await call(
    {
      name: "note.resolve",
      params: {
        id: "1",
        text: "Each bar has its count above it. The chart is 32 px taller, so Thursday still fits.",
      },
    },
    AGENT,
  );
}
