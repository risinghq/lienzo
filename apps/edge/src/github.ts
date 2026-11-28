const encoder = new TextEncoder();

function base64url(bytes: ArrayBuffer | Uint8Array | string): string {
  const raw = typeof bytes === "string" ? encoder.encode(bytes) : new Uint8Array(bytes);
  let binary = "";
  for (const byte of raw) binary += String.fromCharCode(byte);

  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

// The App's own credential, valid ten minutes. `pem` is a PKCS#8 key: Web
// Crypto imports no other form.
export async function appJwt(id: string, pem: string, now = Date.now()): Promise<string> {
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\s/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    "pkcs8",
    der,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const seconds = Math.floor(now / 1000);
  const unsigned = `${base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${base64url(
    JSON.stringify({ iat: seconds - 60, exp: seconds + 9 * 60, iss: id }),
  )}`;
  const signature = await crypto.subtle.sign(key.algorithm, key, encoder.encode(unsigned));

  return `${unsigned}.${base64url(signature)}`;
}

type Credentials = { id: string; key: string };

async function api(path: string, jwt: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${jwt}`,
      accept: "application/vnd.github+json",
      "user-agent": "lienzo-edge",
      "x-github-api-version": "2022-11-28",
    },
  });
}

// A token that reads `owner/name` and nothing else, for the hour at most.
// Undefined when the App is not installed there, so a public repository is
// cloned without one.
export async function readToken(
  { id, key }: Credentials,
  repo: string,
): Promise<string | undefined> {
  const jwt = await appJwt(id, key);
  const installation = await api(`/repos/${repo}/installation`, jwt);
  if (installation.status === 404) return undefined;
  if (!installation.ok) throw new Error(`GitHub answered ${installation.status} for ${repo}`);

  const { id: installationId } = (await installation.json()) as { id: number };
  const minted = await api(`/app/installations/${installationId}/access_tokens`, jwt, {
    method: "POST",
    body: JSON.stringify({
      repositories: [repo.split("/")[1]],
      permissions: { contents: "read" },
    }),
  });
  if (!minted.ok) throw new Error(`GitHub refused a token for ${repo}: ${minted.status}`);

  return ((await minted.json()) as { token: string }).token;
}
