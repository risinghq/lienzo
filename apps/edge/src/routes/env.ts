import type { AccountEnv } from "../people/accounts.ts";
import type { EpochHolder } from "../lib/epoch.ts";
import type { SessionHolder } from "../sessions/sessions.ts";

// What `wrangler.jsonc` binds to the Worker.
export type Env = AccountEnv & {
  CAPTURES: R2Bucket;

  // The built files of apps/site.
  SITE: Fetcher;

  // One JobRunner container per distinct job.
  JOBS: DurableObjectNamespace;

  // One SessionRunner container per authoring session.
  SESSIONS: DurableObjectNamespace<SessionHolder>;

  // One ShareRoom per shared dev server.
  SHARES: DurableObjectNamespace<EpochHolder>;

  // The bearer token of the service itself. A Worker secret, never in the repo.
  TOKEN: string;

  // The host of the API. Any other host that reaches the Worker and is not a
  // session's goes on to its origin.
  UI_HOST?: string;

  // `owner/name@sha`: the public repository "Try the sample" opens. Without it
  // the sample is off.
  SAMPLE?: string;
};
