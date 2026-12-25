import type { Print } from "../prints.ts";

type Props = { print: Print };

export function PrintCard({ print }: Props) {
  return (
    <a href={`/prints/${print.id}`} className="group flex flex-col gap-4">
      <div className="flex aspect-[4/5] min-h-0 items-center justify-center bg-ink/5 p-6">
        <img
          src={print.image}
          alt={print.title}
          className="max-h-full min-h-0 object-contain shadow-lg"
        />
      </div>
      <div className="flex justify-between gap-4">
        <div>
          <h3 className="font-medium group-hover:underline">{print.title}</h3>
          <p className="text-sm text-stone">
            {print.artist}, {print.year}
          </p>
        </div>
        <p className="tabular-nums">${print.price}</p>
      </div>
    </a>
  );
}
