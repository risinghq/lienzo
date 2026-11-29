import { createMemo, For, Show } from "solid-js";
import type { RuleData } from "../../../src/protocol.ts";
import { Hint } from "../parts/Hint.tsx";
import type { Target } from "../state/selection.ts";
import { Classes } from "./Classes.tsx";
import { Heading } from "./Heading.tsx";
import { ruleKey, sameRule } from "./matched.ts";
import { lastPlainRule, type Read } from "./read.ts";
import { Rule } from "./Rule.tsx";
import { State } from "./State.tsx";
import { Structure } from "./Structure.tsx";
import { Style } from "./Style.tsx";
import { Text } from "./Text.tsx";

export function Details(props: { target: Target; read: Read; page: RuleData[] }) {
  const data = () => props.read.data;
  const rules = createMemo(() => {
    const found = props.page;
    const known = (rule: RuleData) => found.some((other) => sameRule(other, rule));

    return [...found, ...props.read.module.filter((rule) => !known(rule))];
  });
  const style = () => props.read.style ?? lastPlainRule(rules());

  return (
    <>
      <Heading target={props.target} tag={data().tag} />
      <Structure at={props.target.at} />
      <State target={props.target} />

      <Show when={data().text !== null}>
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

      <Show when={style()}>
        {(style) => <Style target={props.target} style={style()} rules={rules()} />}
      </Show>
    </>
  );
}
