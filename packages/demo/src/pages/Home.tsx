import { Button } from "../parts/Button.tsx";
import { Header } from "../parts/Header.tsx";
import { PrintCard } from "../parts/PrintCard.tsx";
import { printOf, prints } from "../prints.ts";

const plum = printOf("plum")!;

export function Home() {
  return (
    <>
      <section className="bg-blossom">
        <Header />
        <div className="grid gap-10 px-5 pt-8 md:grid-cols-[1fr_30rem] md:px-gutter">
          <div className="flex flex-col items-start gap-6 md:pb-16">
            <h1 className="font-display text-5xl leading-none tracking-tight md:text-8xl">
              Edo, printed again by hand
            </h1>
            <p className="max-w-md text-lg">
              Seven woodblock prints from the 1800s, cut and printed in our studio on mulberry
              paper.
            </p>
            <div className="flex gap-3">
              <Button size="large">See the prints</Button>
              <Button size="large" tone="quiet">
                Visit the studio
              </Button>
            </div>
          </div>
          <img
            src={plum.image}
            alt={plum.title}
            className="h-80 w-full object-cover object-top md:h-160"
          />
        </div>
      </section>

      <section id="prints" className="px-5 py-16 md:px-gutter md:py-24">
        <h2 className="mb-10 font-display text-4xl">The prints</h2>
        <div className="grid gap-x-6 gap-y-12 md:grid-cols-3">
          {prints.slice(0, 6).map((print) => (
            <PrintCard key={print.id} print={print} />
          ))}
        </div>
      </section>

      <section id="paper" className="bg-indigo px-5 py-16 text-paper md:px-gutter md:py-24">
        <p className="max-w-4xl font-display text-3xl leading-tight md:text-5xl">
          Each sheet passes under the hand eleven times, once for each colour, and dries for two
          days.
        </p>
      </section>
    </>
  );
}
