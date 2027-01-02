import { open, seal } from "../lib/cookies.ts";
import type { Kind } from "../records/db.ts";

// What a claim lets its holder do on a host. An editor runs commands. A viewer
// only reads. An agent reaches the MCP endpoint and nothing else.
export type Role = "editor" | "viewer" | "agent";

const ROLES: readonly string[] = ["editor", "viewer", "agent"];

// Where a claim is presented: in a link that opens a host, in the host's cookie,
// as an agent's token, or where a person puts their account to a link's claim.
export type Use = "enter" | "host" | "agent" | "join";

export type Host = { label: string; epoch: number };

export type Claim = Host & {
  role: Role;

  // The object behind the host, in a claim used on many requests, so none of
  // them has to ask the registry for it.
  object?: { kind: Kind; id: string };

  // The GitHub login of its holder, or absent for someone who only had a link.
  login?: string;
};

export function sealClaim(
  secret: string,
  use: Use,
  { label, role, epoch, object, login = "" }: Claim,
  seconds: number,
  now = Date.now(),
): Promise<string> {
  const { kind = "", id = "" } = object ?? {};

  return seal(secret, [use, label, role, epoch, kind, id, login].join(":"), seconds, now);
}

// The claim `sealed` holds, or undefined when it is forged, expired or made for
// another use.
export async function openClaim(
  secret: string,
  use: Use,
  sealed: string,
): Promise<Claim | undefined> {
  const [found, label, role, epoch, kind, id, login] = ((await open(secret, sealed)) ?? "").split(
    ":",
  );
  if (found !== use || !label || !ROLES.includes(role!)) return undefined;

  return {
    label,
    role: role as Role,
    epoch: Number(epoch),
    object: id ? { kind: kind as Kind, id } : undefined,
    login: login || undefined,
  };
}

// Whether a claim opens this host. One issued before the host's last revocation
// does not.
export const isFor = (claim: Claim, { label, epoch }: Host) =>
  claim.label === label && claim.epoch === epoch;

export const ENTER = "/__lz/enter";
const GRANT_SECONDS = 60;

// A link that opens a host for whoever follows it, for a minute unless it says
// longer. A `login` is the person it was made for, whom the canvas then names.
export async function grantUrl(
  secret: string,
  { label, epoch, login }: Host & { login?: string },
  role: Role,
  domain: string,
  canvas: string,
  now = Date.now(),
  seconds = GRANT_SECONDS,
): Promise<string> {
  const url = new URL(`https://${label}.${domain}${ENTER}`);
  const grant = await sealClaim(secret, "enter", { label, epoch, role, login }, seconds, now);
  url.searchParams.set("grant", grant);
  url.searchParams.set("next", canvas);

  return url.toString();
}
