import { For, Show } from "solid-js";
import { Hint } from "../parts/Hint.tsx";
import { sharedClasses } from "../state/source/classes.ts";
import { ruleKey } from "../state/link/matched.ts";
import type { Detail } from "../state/source/read.ts";
import { selection, type Target } from "../state/frames/selection.ts";
import { Added } from "./Added.tsx";
import { Classes } from "./Classes.tsx";
import { Component } from "./Component.tsx";
import { createLook } from "./look.ts";
import { Picture } from "./Picture.tsx";
import { Pieces } from "./Pieces.tsx";
import { Rule } from "./Rule.tsx";
import { State } from "./State.tsx";
import { Structure } from "./Structure.tsx";
import { Style } from "./Style.tsx";
import { Text } from "./Text.tsx";

export function Details(props: { target: Target; detail: Detail }) {
  const look = createLook();
  const data = () => props.detail.data;
  const rules = () => props.detail.rules;
  const shown = () => [...rules(), ...props.detail.generated];

  return (
    <>
      <Show when={selection().length === 1 && data().image}>
        <Picture at={props.target.at} />
      </Show>
      <Show when={selection().length === 1}>
        <Component />
      </Show>
      <Show when={data().text !== null} fallback={<Pieces at={props.target.at} />}>
        <Text at={props.target.at} text={data().text ?? ""} />
      </Show>

      <Style isWritable={props.detail.style !== undefined} look={look} />

      <Show
        when={sharedClasses()}
        fallback={
          <Show when={data().classes === null && rules().length === 0}>
            <Hint class="border-b border-line text-small">
              Code computes this element's classes, so there is no single text to change. Ask an
              agent for the change with this location.
            </Hint>
          </Show>
        }
      >
        {(shared) => <Classes shared={shared()} />}
      </Show>

      <For each={shown().map(ruleKey)}>
        {(key) => (
          <Rule
            rule={shown().find((rule) => ruleKey(rule) === key)!}
            background={
              rules().some((rule) => ruleKey(rule) === key) ? look.background() : undefined
            }
          />
        )}
      </For>

      <Show when={selection().length === 1}>
        <Added />
      </Show>
      <State target={props.target} />
      <Structure at={props.target.at} />
    </>
  );
}
