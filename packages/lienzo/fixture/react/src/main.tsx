import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { Badges } from "./Badges.tsx";
import "./style.css";
import "./plain.css";

createRoot(document.getElementById("root")!).render(
  <>
    <App />
    <Badges />
  </>,
);
