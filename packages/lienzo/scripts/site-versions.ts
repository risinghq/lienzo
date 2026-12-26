// The top of the demo's home page as an agent would leave it when a note asks
// for three versions: each beside the original, hidden until the canvas shows it.
const FULL_SHEET = `
      <section
        data-lienzo-variation="top"
        data-lienzo-version="full sheet"
        hidden
        className="relative h-211 overflow-hidden"
      >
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

const IN_THE_RAIN = `
      <section
        data-lienzo-variation="top"
        data-lienzo-version="in the rain"
        hidden
        className="flex h-211 flex-col bg-indigo text-paper"
      >
        <Header />
        <img src={printOf("shower")!.image} alt="" className="h-110 w-full object-cover" />
        <h1 className="px-5 pt-7 font-display text-5xl leading-none tracking-tight">
          Edo, printed again by hand
        </h1>
        <p className="px-5 pt-5 text-lg text-paper/85">
          Seven woodblock prints, cut in our studio on mulberry paper.
        </p>
      </section>`;

const WALL = `
      <section
        data-lienzo-variation="top"
        data-lienzo-version="on the wall"
        hidden
        className="h-211 overflow-hidden bg-paper"
      >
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

export function VERSIONS(home: string): string {
  const original = '<section className="bg-blossom">';
  const end = "</section>";
  if (!home.includes(original)) throw new Error("the demo's home page has another first section");

  const marked = original.replace(
    "<section",
    '<section data-lienzo-variation="top" data-lienzo-version="original"',
  );

  return home
    .replace(original, marked)
    .replace(end, [end, FULL_SHEET, IN_THE_RAIN, WALL].join("\n"));
}
