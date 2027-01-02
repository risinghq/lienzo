// The epoch of the claim a request came in with. The worker sets it on every
// request it forwards for a caller, over any value the caller sent.
export const EPOCH = "x-lz-epoch";

const STORED = "epoch";

// The object behind a host. It keeps the host's epoch, so a request needs no
// registry lookup on its way there.
export type EpochHolder = Rpc.DurableObjectBranded & {
  raiseEpoch(epoch: number): Promise<void>;
};

export async function raise(storage: DurableObjectStorage, epoch: number): Promise<void> {
  if (epoch > ((await storage.get<number>(STORED)) ?? 0)) await storage.put(STORED, epoch);
}

// The refusal of a request whose claim was issued before the last revocation,
// or undefined when it may pass. A claim is signed, so a later epoch than the
// stored one is a revocation this object has not heard of. The worker's own
// requests carry no epoch.
export async function refusal(
  storage: DurableObjectStorage,
  request: Request,
): Promise<Response | undefined> {
  const claimed = request.headers.get(EPOCH);
  if (claimed === null) return undefined;

  await raise(storage, Number(claimed));
  if (Number(claimed) >= ((await storage.get<number>(STORED)) ?? 0)) return undefined;

  return new Response("open this session from its project page", { status: 403 });
}
