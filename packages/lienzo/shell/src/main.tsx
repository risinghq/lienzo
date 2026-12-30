import { render } from "@solidjs/web";
import { Errored } from "solid-js";
import { App } from "./App.tsx";
import { Broken } from "./Broken.tsx";
import { listen } from "./channel.ts";
import { followAnswers } from "./state/answers.ts";
import { connect } from "./state/hearing.ts";
import { dropGone } from "./state/places.ts";
import "./style.css";

render(
  () => (
    <Errored fallback={(error) => <Broken why={error()} />}>
      <App />
    </Errored>
  ),
  document.getElementById("root")!,
);
connect();
followAnswers();
dropGone();
listen();
