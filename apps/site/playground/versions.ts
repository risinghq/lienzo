// The top of the demo's home page in four versions, as an agent leaves them when
// a note asks for more than one, and what it does once a person keeps one.
import path from "path-browserify";
import { readText, write } from "./server/files.ts";
import { ROOT } from "./server/project.ts";
import { call, onCall, writeAs } from "./server/server.ts";

const AGENT = "Claude";
const HOME = "src/pages/Home.tsx";
const END = "</section>";

const FULL_SHEET = `<section className="relative h-211 overflow-hidden">
        <img src={plum.image} alt="" className="absolute inset-0 size-full object-cover" />
        <div className="relative bg-paper">
          <Header />
        </div>
        <div className="absolute inset-x-0 bottom-0 bg-paper px-5 pt-6 pb-7">
          <h1 className="font-display text-5xl leading-none tracking-tight">
            Edo, printed again by hand
          </h1>
          <div className="flex items-center justify-between pt-6">
            <p className="font-medium">Seven prints, from $68</p>
            <Button>See them</Button>
          </div>
        </div>
      </section>`;

const IN_THE_RAIN = `<section className="flex h-211 flex-col bg-indigo text-paper">
        <Header />
        <img src={printOf("shower")!.image} alt="" className="h-110 w-full object-cover" />
        <h1 className="px-5 pt-7 font-display text-5xl leading-none tracking-tight">
          Edo, printed again by hand
        </h1>
        <p className="px-5 pt-5 text-lg text-paper/85">
          Seven woodblock prints, cut in our studio on mulberry paper.
        </p>
      </section>`;

const ON_THE_WALL = `<section className="h-211 overflow-hidden bg-paper">
        <Header />
        <h1 className="px-5 pt-4 pb-8 font-display text-5xl leading-none tracking-tight">
          Edo, printed again by hand
        </h1>
        <div className="grid grid-cols-2 gap-3 px-5">
          {["eagle", "maples", "iris", "temple"].map((id) => (
            <img
              key={id}
              src={printOf(id)!.image}
              alt=""
              className="h-68 w-full object-cover object-top"
            />
          ))}
        </div>
      </section>`;

const before = readText(path.join(ROOT, HOME));
const top = before.slice(before.indexOf("<section"), before.indexOf(END) + END.length);

const versions = new Map([
  ["original", top],
  ["full-sheet", FULL_SHEET],
  ["in-the-rain", IN_THE_RAIN],
  ["on-the-wall", ON_THE_WALL],
]);

export const VERSION_NAMES = [...versions.keys()];

function marked([name, section]: [string, string]) {
  const hidden = name === "original" ? "" : " hidden";

  return section.replace(
    "<section",
    `<section data-lienzo-variation="top" data-lienzo-version="${name}"${hidden}`,
  );
}

export function writeVersions() {
  const all = [...versions].map(marked).join("\n\n      ");

  write(
    path.join(ROOT, HOME),
    before.replace(top, () => all),
  );
}

// "Keep" on the canvas leaves a note for the person's agent. None runs here, so
// this does what the note asks.
export function keepWhenAsked() {
  onCall(({ name, params }, data) => {
    const kept = /^Keep the version "(.+?)"/.exec(params.text ?? "")?.[1];
    const section = kept && versions.get(kept);
    if (name !== "note.add" || !section) return;

    void keep(String((data as { id: number }).id), section);
  });
}

async function keep(id: string, section: string) {
  await call({ name: "note.take", params: { id } }, AGENT);

  writeAs(
    "agent",
    HOME,
    before.replace(top, () => section),
  );

  await call(
    { name: "note.resolve", params: { id, text: "It is the only one in Home.tsx now." } },
    AGENT,
  );
}
