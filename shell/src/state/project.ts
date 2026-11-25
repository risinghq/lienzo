import { createSignal } from "solid-js";
import type { ProjectInfo } from "../../../src/protocol.ts";
import { project } from "../api.ts";

// What the server knows about the project. Undefined until it answers.
export const [info, setInfo] = createSignal<ProjectInfo>();

void project().then(setInfo);
