import { fileOf } from "../../../src/source/location.ts";
import { createDraft } from "../notes/draft.ts";
import { addAreaNote, begin } from "../state/features/notes.ts";
import { dropMark, type Area } from "../state/frames/selection.ts";
import { Ask } from "./Ask.tsx";

// Asks an agent to change a part of the page that the user drew.
export function AreaNote(props: { area: Area }) {
  const draft = createDraft(
    async (text, attached) => {
      const { area } = props;
      const result = await addAreaNote(area, text, await attached);
      if (result.ok) dropMark(area);

      return result;
    },
    () => begin(props.area.target.frame),
  );

  const where = () => {
    const { box, target } = props.area;
    const size = `${Math.round(box.width)} × ${Math.round(box.height)} px`;
    return `The outlined area, ${size}, in ${fileOf(target.at)}`;
  };

  return (
    <Ask
      label="Note on an area, for an agent"
      name="area"
      question="What should change here?"
      where={where()}
      draft={draft}
      cancel={() => dropMark(props.area)}
    />
  );
}
