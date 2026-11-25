"use client";

import { useState } from "react";

export function Card() {
  const [count, setCount] = useState(0);

  return (
    <section id="card" className="card">
      <p>A card</p>
      <button onClick={() => setCount(count + 1)}>{count}</button>
    </section>
  );
}
