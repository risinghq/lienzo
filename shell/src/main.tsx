import { render } from "solid-js/web";
import { App } from "./App.tsx";
import { listen } from "./channel.ts";
import "./style.css";

render(() => <App />, document.getElementById("root")!);
listen();
