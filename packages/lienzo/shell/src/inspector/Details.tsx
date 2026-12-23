import { For, Show } from "solid-js";
import { Hint } from "../parts/Hint.tsx";
import { ruleKey } from "../state/matched.ts";
import type { Detail } from "../state/read.ts";
import { selection, type Target } from "../state/selection.ts";
import { Classes } from "./Classes.tsx";
import { Component } from "./Component.tsx";
import { Heading } from "./Heading.tsx";
import { Leave } from "./Leave.tsx";
import { Pieces } from "./Pieces.tsx";
import { Rule } from "./Rule.tsx";
import { State } from "./State.tsx";
import { Structure } from "./Structure.tsx";
import { Style } from "./Style.tsx";
import { Text } from "./Text.tsx";

export function Details(props: { target: Target; detail: Detail }) {
  const data = () => props.detail.data;
  const rules = () => props.detail.rules;

  return (
    <>
      <Heading target={props.target} tag={data().tag} />
      <Leave />
      <Structure at={props.target.at} />
      <Show when={selection().length === 1}>
        <Component />
      </Show>
      <Show when={data().text !== null} fallback={<Pieces at={props.target.at} />}>
        <Text at={props.target.at} text={data().text ?? ""} />
      </Show>

      <Show
        when={data().classes !== null}
        fallback={
          <Show when={rules().length === 0}>
            <Hint>
              Code computes this element's classes, so there is no single text to change. Ask an
              agent for the change with this location.
            </Hint>
          </Show>
        }
      >
        <Classes at={props.target.at} list={data().classes ?? ""} />
      </Show>

      <For each={rules().map(ruleKey)}>
        {(key) => <Rule rule={rules().find((rule) => ruleKey(rule) === key)!} />}
      </For>

      <Show when={props.detail.style}>
        <Style target={props.target} />
      </Show>

      <State target={props.target} />
    </>
  );
}
