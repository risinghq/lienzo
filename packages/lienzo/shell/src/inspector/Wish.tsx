import { createSignal } from "solid-js";
import { parseLocation } from "../../../src/source/location.ts";
import { createDraft } from "../notes/draft.ts";
import { addNote, begin } from "../state/notes.ts";
import { setGap, type Gap } from "../state/selection.ts";
import { Ask } from "./Ask.tsx";
import { Versions } from "./Leave.tsx";

const WHERE = { before: "Before", after: "After", inside: "Inside" };

// Asks an agent to write something new where the user pointed.
export function Wish(props: { gap: Gap }) {
  const [versions, setVersions] = createSignal("");

  const draft = createDraft(
    async (text, attached) => {
      const { target, place } = props.gap;
      const wish = { place, ...(versions() && { versions: versions() }) };
      const result = await addNote([target], text, await attached, wish);
      if (result.ok) setGap(undefined);

      return result;
    },
    () => begin(props.gap.target.frame),
  );

  const where = () =>
    `${WHERE[props.gap.place]} the outlined element, in ${parseLocation(props.gap.target.at).file}`;

  return (
    <Ask
      label="Something new, by an agent"
      name="wish"
      question="What should go here?"
      where={where()}
      draft={draft}
      cancel={() => setGap(undefined)}
    >
      <Versions value={versions()} none="Write it once" counts={[2, 3]} set={setVersions} />
    </Ask>
  );
}
