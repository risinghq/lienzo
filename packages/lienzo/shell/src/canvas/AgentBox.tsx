import { place, type Rect } from "../lib/spacing.ts";

// An element an agent works on. Its outline leaves room for the selection's.
export function AgentBox(props: { agent: string; doing?: string; box: Rect }) {
  return (
    <div
      class="absolute outline-2 outline-offset-2 outline-agent"
      data-agent={props.agent}
      style={place(props.box)}
    >
      <span class="absolute -right-1 bottom-[calc(100%+6px)] rounded bg-agent px-1.5 py-px text-tag font-medium whitespace-nowrap text-on-accent">
        {props.doing ? `${props.agent}: ${props.doing}` : props.agent}
      </span>
    </div>
  );
}
