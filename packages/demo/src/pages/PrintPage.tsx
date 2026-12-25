import { Button } from "../parts/Button.tsx";
import { Header } from "../parts/Header.tsx";
import type { Print } from "../prints.ts";

type Props = { print: Print };

export function PrintPage({ print }: Props) {
  return (
    <>
      <Header />
      <main className="grid gap-10 px-5 pb-16 md:grid-cols-2 md:px-gutter">
        <div className="flex items-center justify-center bg-ink/5 p-10">
          <img src={print.image} alt={print.title} className="max-h-155 shadow-2xl" />
        </div>
        <div className="flex max-w-lg flex-col items-start gap-6 md:pt-10">
          <h1 className="font-display text-4xl leading-tight md:text-6xl">{print.title}</h1>
          <p className="text-stone">
            {print.artist}, {print.year}
          </p>
          <p className="text-lg leading-relaxed">{print.about}</p>
          <dl className="grid w-full grid-cols-2 gap-y-3 border-y border-line py-5">
            <dt className="text-stone">Sheet</dt>
            <dd>A3, 297 × 420 mm</dd>
            <dt className="text-stone">Paper</dt>
            <dd>Mulberry, 90 g</dd>
            <dt className="text-stone">Ready in</dt>
            <dd>Five days</dd>
          </dl>
          <div className="flex items-center gap-5">
            <Button size="large">Order for ${print.price}</Button>
            <p className="text-sm text-stone">Post is included</p>
          </div>
        </div>
      </main>
    </>
  );
}
