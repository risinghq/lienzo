// A public name of two parts or more. Its last part starts with a letter, so no
// IP address is one.
const PUBLIC_NAME =
  /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;

const MOST_HOSTS = 20;

export type Network = { ok: true; hosts: string[] } | { ok: false; reason: string };

// People paste the address they call, so a whole URL names its host.
function hostIn(entry: string): string | undefined {
  try {
    const { hostname } = new URL(entry.includes("://") ? entry : `https://${entry}`);

    return PUBLIC_NAME.test(hostname) ? hostname : undefined;
  } catch {
    return undefined;
  }
}

// The hosts a person typed, one to a line.
export function networkIn(text: string): Network {
  const hosts = new Set<string>();

  for (const entry of text.split(/[\s,]+/).filter(Boolean)) {
    const host = hostIn(entry);
    if (!host) {
      return { ok: false, reason: `"${entry}" is not a site's name, like api.example.com.` };
    }
    hosts.add(host);
  }
  if (hosts.size > MOST_HOSTS) {
    return { ok: false, reason: `A project can reach ${MOST_HOSTS} sites at most.` };
  }

  return { ok: true, hosts: [...hosts] };
}
