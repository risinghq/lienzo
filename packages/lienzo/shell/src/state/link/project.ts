import { createSignal } from "solid-js";
import type { ProjectInfo } from "../../../../src/protocol.ts";
import { project } from "../../api.ts";

export const loaded = project();

export const [info, setInfo] = createSignal<ProjectInfo>();

void loaded.then(setInfo);
