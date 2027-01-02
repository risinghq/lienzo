import { createSignal } from "solid-js";
import { fileOf } from "../../../src/source/location.ts";
import { createDraft } from "../notes/draft.ts";
import { addNote, begin } from "../state/features/notes.ts";
import { dropMark, type Gap } from "../state/frames/selection.ts";
import { Ask } from "./Ask.tsx";
import { Versions } from "./Leave.tsx";

const WHERE = { before: "Before", after: "After", inside: "Inside" };

// Asks an agent to write something new where the user pointed.
export function Wish(props: { gap: Gap }) {
  const [versions, setVersions] = createSignal("");

  const draft = createDraft(
    async (text, attached) => {
      const { gap } = props;
      const wish = { place: gap.place, ...(versions() && { versions: versions() }) };
      const result = await addNote([gap.target], text, await attached, wish);
      if (result.ok) dropMark(gap);

      return result;
    },
    () => begin(props.gap.target.frame),
  );

  const where = () =>
    `${WHERE[props.gap.place]} the outlined element, in ${fileOf(props.gap.target.at)}`;

  return (
    <Ask
      label="Something new, by an agent"
      name="wish"
      question="What should go here?"
      where={where()}
      draft={draft}
      cancel={() => dropMark(props.gap)}
    >
      <Versions value={versions()} none="Write it once" counts={[2, 3]} set={setVersions} />
    </Ask>
  );
}
