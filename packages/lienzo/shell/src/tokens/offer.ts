import type { Trial } from "../parts/trial.ts";
import { clearNotice, offerTokens } from "../state/link/notice.ts";
import { isSame, selected } from "../state/frames/selection.ts";
import { tokens } from "../state/source/tokens.ts";
import { fitting, standingFor } from "./fits.ts";

type Written = { ok: boolean; data?: unknown };
type Write = (value: string) => Promise<Written | undefined>;

const MOST = 3;

// A class such as `p-4` reads the token already. One such as `p-[16px]` states
// the value.
const isNamedClass = ({ data }: Written) => {
  const name = (data as { class?: string } | undefined)?.class;

  return name !== undefined && !name.includes("[");
};

// Writes a value, and offers the tokens that come to the same in its place.
export const offering =
  (property: string, write: Write): Write =>
  async (value) => {
    const target = selected();
    const result = await write(value);
    if (!result?.ok || value === "" || value.includes("var(") || isNamedClass(result)) {
      return result;
    }

    const names = standingFor(fitting(tokens(), property), property, value).slice(0, MOST);
    if (names.length > 0) {
      offerTokens(value, {
        names,
        // The write is to what is selected, so the offer goes with it.
        stands: () => isSame(selected(), target),
        use(name) {
          clearNotice();
          void write(`var(${name})`);
        },
      });
    }

    return result;
  };

// The same for a value that is tried in the page before it is written.
export const offeringAfter = (property: string, trial: Trial | undefined): Trial | undefined =>
  trial && { ...trial, keep: offering(property, trial.keep) };
