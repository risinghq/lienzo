import { Home } from "./pages/Home.tsx";
import { Missing } from "./pages/Missing.tsx";
import { PrintPage } from "./pages/PrintPage.tsx";
import { Studio } from "./pages/Studio.tsx";
import { printOf } from "./prints.ts";

const PRINT = /^\/prints\/([a-z]+)$/;

export function App() {
  const path = location.pathname;
  if (path === "/") return <Home />;
  if (path === "/studio") return <Studio />;

  const print = printOf(PRINT.exec(path)?.[1]);

  return print ? <PrintPage print={print} /> : <Missing />;
}
