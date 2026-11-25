import { useState } from "react";
import styles from "./card.module.css";

const tone = "text-slate-900";

export function App() {
  const [count, setCount] = useState(0);
  return (
    <main className="flex flex-col items-start gap-2 p-6">
      <h1 className={tone}>Fixture</h1>
      <button
        id="save"
        className="rounded bg-slate-900 p-2 text-white md:p-3"
        onClick={() => setCount(count + 1)}
      >
        Saved {count}
      </button>
      <p id="plain">No classes yet</p>
      <p id="brand" className="text-brand">
        Brand
      </p>
      <p id="module" className={styles.card}>
        Module
      </p>
      <p id="narrow" className={styles.narrow}>
        Narrow
      </p>
    </main>
  );
}
