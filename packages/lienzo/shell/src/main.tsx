import { render } from "solid-js/web";
import { App } from "./App.tsx";
import { listen } from "./channel.ts";
import { followAnswers } from "./state/answers.ts";
import { connect } from "./state/hearing.ts";
import { dropGone } from "./state/places.ts";
import "./style.css";

render(() => <App />, document.getElementById("root")!);
connect();
followAnswers();
dropGone();
listen();
