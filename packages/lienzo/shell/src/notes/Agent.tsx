import { Shimmer } from "@risinghq/ui/solid/feedback";
import { createEffect, createMemo, For, Show } from "solid-js";
import { waitsForAgent } from "../../../src/protocol.ts";
import { startable } from "../api.ts";
import { Button } from "../parts/Button.tsx";
import { createAnswer } from "../state/lib/answer.ts";
import { asked, problem, startAgent, stopAgents } from "../state/features/agents.ts";
import { listening, unresolved } from "../state/features/notes.ts";

const TITLES: Record<string, string> = { claude: "Claude Code", codex: "Codex" };
const titleOf = (name: string) => TITLES[name] ?? name;

function workOf(): string {
  const waiting = unresolved().filter(waitsForAgent).length;
  if (waiting === 0) return "each note you leave";

  return waiting === 1
    ? "the note that waits, and each new one"
    : `the ${waiting} notes that wait, and each new one`;
}

function isStarting(name: string) {
  const now = asked();

  return now?.what === "start" && now.name === name;
}

function stateOf(names: string[]): string {
  const now = asked();
  if (now?.what === "start") {
    return `Starting ${titleOf(now.name)}. The first start downloads its adapter.`;
  }
  if (now) return "Stopping…";

  if (listening().length > 0) {
    return `${listening().map(titleOf).join(" and ")} does your notes as you leave them.`;
  }
  if (names.length === 0) {
    return "To start an agent from here, install Claude Code or Codex on the machine that runs lienzo.";
  }

  return `An agent can do ${workOf()}. It runs on your machine and your own account.`;
}

// Starts and stops the agent that does the notes. Someone who may not, such as
// a guest, does not see it.
export function Agent() {
  const names = createAnswer(startable);
  let strip: HTMLElement | undefined;

  // The pressed button leaves with the state it was for, so the focus goes to
  // the one that takes its place.
  let hadFocus = false;
  const press = (action: () => Promise<void>) => {
    if (asked()) return;
    hadFocus = true;
    void action();
  };
  const isListening = createMemo(() => listening().length > 0);
  createEffect(
    isListening,
    () => {
      if (hadFocus) strip?.querySelector("button")?.focus();
      hadFocus = false;
    },
    { defer: true },
  );

  return (
    <Show when={names()}>
      {(startable) => (
        <section
          ref={strip}
          class="grid gap-2 border-b border-line px-3 py-3"
          aria-label="Agent for notes"
        >
          <p role="status" class="text-muted">
            <Show when={asked()} fallback={stateOf(startable())}>
              <Shimmer>{stateOf(startable())}</Shimmer>
            </Show>
          </p>

          <Show when={problem()}>
            {(why) => (
              <p role="alert" class="wrap-break-word">
                It did not start: {why()}
              </p>
            )}
          </Show>

          <div class="flex flex-wrap gap-2 empty:hidden">
            <Show
              when={listening().length === 0}
              fallback={
                <Button
                  busy={asked()?.what === "stop" && "Stopping"}
                  onClick={() => press(stopAgents)}
                >
                  Stop the agent
                </Button>
              }
            >
              <For each={startable()}>
                {(name) => (
                  <Button
                    busy={isStarting(name) && "Starting"}
                    onClick={() => press(() => startAgent(name))}
                  >
                    Start {titleOf(name)}
                  </Button>
                )}
              </For>
            </Show>
          </div>
        </section>
      )}
    </Show>
  );
}
