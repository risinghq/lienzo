import { For, Match, Switch } from "solid-js";
import type { TokenData } from "../../../src/protocol.ts";
import { colorBranches, resolveColor } from "../parts/colorValue.ts";
import { isColor } from "../parts/colorPreview.ts";
import { themesOf, tokensIn } from "../state/source/tokens.ts";
import styles from "./Specimen.module.css";

// What a token that is no colour is drawn as, by what its name says it is for.
const DRAWN = [
  { named: /^--([\w-]+-)?(spacing|space|gap)(-|$)/, property: "width", look: styles.length },
  { named: /^--([\w-]+-)?(radius|rounded)(-|$)/, property: "border-radius", look: styles.corner },
  { named: /^--([\w-]+-)?shadow(-|$)/, property: "box-shadow", look: styles.shadow },
  { named: /^--(text|font-size)(-|$)/, property: "font-size", look: styles.text },
];

const valueIn = ({ value, theme }: TokenData) => resolveColor(value, tokensIn(theme));

// The colour a token has without a theme, then the one of each theme.
const coloursOf = (token: TokenData): string[] => [
  ...new Set([token, ...themesOf(token)].map(valueIn).flatMap(colorBranches).filter(isColor)),
];

function drawnAs(token: TokenData) {
  const value = valueIn(token);
  const found = DRAWN.find(
    ({ named, property }) => named.test(token.name) && CSS.supports(property, value),
  );

  return found && { ...found, value };
}

// A picture of what a token is. One that cannot be drawn has none.
export function Specimen(props: { token: TokenData }) {
  const colours = () => coloursOf(props.token);

  return (
    <Switch>
      <Match when={colours().length > 0}>
        <span class={styles.colours} aria-hidden="true">
          <For each={colours()}>{(value) => <span style={{ "background-color": value }} />}</For>
        </span>
      </Match>
      <Match when={drawnAs(props.token)}>
        {(drawn) => (
          <span class={styles.stage} aria-hidden="true">
            <span class={drawn().look} style={{ [drawn().property]: drawn().value }}>
              {drawn().property === "font-size" ? "Ag" : undefined}
            </span>
          </span>
        )}
      </Match>
    </Switch>
  );
}
