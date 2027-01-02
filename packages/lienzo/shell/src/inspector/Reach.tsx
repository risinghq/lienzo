import { Choice } from "../parts/Choice.tsx";
import { everywhere, setEverywhere } from "../state/source/writing.ts";

// Whether an edit holds from this frame's width up, or on every screen.
export function Reach(props: { narrow: string }) {
  return (
    <Choice
      label="Where it applies"
      title="Where a change of style applies"
      options={[
        { label: props.narrow, isOn: !everywhere(), choose: () => setEverywhere(false) },
        { label: "All screens", isOn: everywhere(), choose: () => setEverywhere(true) },
      ]}
    />
  );
}
