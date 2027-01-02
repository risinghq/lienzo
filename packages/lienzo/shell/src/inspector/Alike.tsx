import { Choice } from "../parts/Choice.tsx";
import { isAlone, setIsAlone } from "../state/source/alike.ts";

// Whether a change of shape also reaches the elements like this one.
export function Alike(props: { count: number }) {
  return (
    <Choice
      label="Which elements change"
      title="Spacing, corners, border width and text size also change on the elements like this one. Colour, margin and size change on this one."
      options={[
        {
          label: `All ${props.count + 1} alike`,
          isOn: !isAlone(),
          choose: () => setIsAlone(false),
        },
        { label: "Only this one", isOn: isAlone(), choose: () => setIsAlone(true) },
      ]}
    />
  );
}
