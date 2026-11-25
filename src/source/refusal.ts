// A refusal carries the reason the source has no single span to change. The
// caller hands it to an agent, which can read the surrounding code.
export type Refusal = { ok: false; reason: string };

export function refuse(reason: string): Refusal {
  return { ok: false, reason };
}
