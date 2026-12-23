import { render } from "solid-js/web";
import { App } from "./App.tsx";
import { listen } from "./channel.ts";
import { followAnswers } from "./state/answers.ts";
import { followFiles } from "./state/following.ts";
import { connect } from "./state/hearing.ts";
import "./style.css";

render(() => <App />, document.getElementById("root")!);
connect();
followAnswers();
followFiles();
listen();
