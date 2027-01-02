// First, since it sets the order of the layers that the parts bring.
import "./style.css";
import { render } from "@solidjs/web";
import { Errored } from "solid-js";
import { App } from "./App.tsx";
import { Broken } from "./Broken.tsx";
import { listen } from "./channel.ts";
import { followAnswers } from "./state/features/answers.ts";
import { connect } from "./state/hearing.ts";
import { dropGone } from "./state/source/places.ts";
import { hearFailures } from "./state/link/problems.ts";

hearFailures();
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
