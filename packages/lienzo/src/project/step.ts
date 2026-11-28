import { z } from "zod";

// One interaction, addressed by the stamp of the element it acts on
// (`file:line:column`, as `data-lz` holds it), so a flow survives restyling.
// A component rendered in a list stamps many elements alike, and `nth` picks
// one by its index among them in document order.
const target = { at: z.string().min(1), nth: z.number().int().min(0).optional() };

export const step = z.discriminatedUnion("do", [
  z.strictObject({ do: z.enum(["click", "hover"]), ...target }),
  z.strictObject({ do: z.literal("fill"), ...target, value: z.string() }),
  z.strictObject({ do: z.literal("press"), ...target, key: z.string().min(1) }),
]);

export type Step = z.infer<typeof step>;
