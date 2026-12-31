import { DEFAULT_EDGE, type Credentials } from "./credentials.ts";

// Posts to the edge a saved sign-in names. The sign-in can be older than the
// edge's address or than the edge's memory of it, so a refusal says how to get
// a new one.
export async function postToEdge(
  { edge, token }: Pick<Credentials, "edge" | "token">,
  route: string,
  body: object,
  call: typeof fetch = fetch,
): Promise<Response> {
  const again = `run \`lienzo login\` to sign in at ${DEFAULT_EDGE}`;

  const response = await call(new URL(route, edge).href, {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  }).catch(() => {
    throw new Error(`${edge} does not answer; check the network, or ${again}`);
  });

  if (response.status === 401) throw new Error(`${edge} does not know your sign-in; ${again}`);
  // The edge refuses in plain text. A page comes from whoever has the address now.
  const isPage = response.headers.get("content-type")?.includes("html");
  if (!response.ok && isPage) throw new Error(`no lienzo runs at ${edge}; ${again}`);

  return response;
}
