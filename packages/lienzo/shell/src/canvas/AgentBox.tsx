import { place, type Rect } from "./spacing.ts";

// An element an agent works on. Its outline leaves room for the selection's.
export function AgentBox(props: { agent: string; doing?: string; box: Rect }) {
  return (
    <div
      class="absolute outline-2 outline-offset-2 outline-agent"
      data-agent={props.agent}
      style={place(props.box)}
    >
      <span
        class="absolute bg-agent px-1 font-mono whitespace-nowrap text-on-accent"
        style={{
          bottom: "calc(100% + 2px)",
          right: "-2px",
          "font-size": "10px",
          "line-height": "16px",
        }}
      >
        {props.doing ? `${props.agent}: ${props.doing}` : props.agent}
      </span>
    </div>
  );
}
