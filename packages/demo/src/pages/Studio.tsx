import { orders, week } from "../orders.ts";
import { Button } from "../parts/Button.tsx";
import { Header } from "../parts/Header.tsx";
import { printOf } from "../prints.ts";

const busiest = Math.max(...week.map(({ printed }) => printed));
const total = week.reduce((sum, { printed }) => sum + printed, 0);

export function Studio() {
  return (
    <>
      <Header />
      <main className="grid gap-12 px-5 pt-6 pb-16 md:grid-cols-[1fr_24rem] md:px-gutter">
        <section>
          <div className="mb-6 flex items-center justify-between">
            <h1 className="font-display text-4xl">Two sheets to print today</h1>
            <Button>Add an order</Button>
          </div>
          <ul className="divide-y divide-line border-y border-line">
            {orders.map((order) => (
              <li key={order.number} className="flex items-center gap-5 py-3">
                <img
                  src={printOf(order.print)?.image}
                  alt=""
                  className="h-20 w-16 object-cover object-top"
                />
                <div className="flex-1">
                  <h2 className="font-medium">{printOf(order.print)?.title}</h2>
                  <p className="text-sm text-stone">
                    {order.name}, {order.size}
                  </p>
                </div>
                <p className="text-sm">{order.state}</p>
                <p className="hidden w-14 text-right text-sm text-stone tabular-nums md:block">
                  {order.number}
                </p>
              </li>
            ))}
          </ul>
        </section>

        <section id="week" className="flex flex-col gap-6 self-start bg-ink p-7 text-paper">
          <h2>Printed this week</h2>
          <p className="font-display text-7xl leading-none">{total}</p>
          <div className="flex h-48 items-end gap-3">
            {week.map(({ day, printed }) => (
              <div key={day} className="flex flex-1 flex-col items-center gap-2 text-sm">
                <div
                  className="w-full bg-blossom"
                  style={{ height: `${(printed / busiest) * 9}rem` }}
                />
                {day}
              </div>
            ))}
          </div>
        </section>
      </main>
    </>
  );
}
