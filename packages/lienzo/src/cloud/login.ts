import type { Credentials } from "./credentials.ts";

export type LoginIo = {
  fetch: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  tell: (message: string) => void;
};

type Device = {
  device_code: string;
  user_code: string;
  verification_uri: string;
  interval: number;
  expires_in: number;
};

const GITHUB = "https://github.com";
const form = (fields: Record<string, string>) => new URLSearchParams(fields);
const asJson = { accept: "application/json" };

async function ok(response: Response, what: string): Promise<Response> {
  if (!response.ok) throw new Error(`${what}: ${response.status} ${await response.text()}`);

  return response;
}

// Signs in with GitHub's device flow and trades the GitHub token for a Lienzo
// one. The GitHub token stays in this process: the edge only checks it.
export async function login(edge: string, io: LoginIo, label: string): Promise<Credentials> {
  const { clientId } = (await (await ok(await io.fetch(`${edge}/cli`), "edge /cli")).json()) as {
    clientId: string;
  };

  const device = (await (
    await ok(
      await io.fetch(`${GITHUB}/login/device/code`, {
        method: "POST",
        headers: asJson,
        body: form({ client_id: clientId }),
      }),
      "GitHub device code",
    )
  ).json()) as Device;
  io.tell(`Open ${device.verification_uri} and enter ${device.user_code}`);

  let interval = device.interval * 1000;
  const until = Date.now() + device.expires_in * 1000;
  while (Date.now() < until) {
    await io.sleep(interval);
    const polled = (await (
      await ok(
        await io.fetch(`${GITHUB}/login/oauth/access_token`, {
          method: "POST",
          headers: asJson,
          body: form({
            client_id: clientId,
            device_code: device.device_code,
            grant_type: "urn:ietf:params:oauth:grant-type:device_code",
          }),
        }),
        "GitHub token",
      )
    ).json()) as { access_token?: string; error?: string };

    if (polled.access_token) {
      const exchanged = await ok(
        await io.fetch(`${edge}/cli/token`, {
          method: "POST",
          body: JSON.stringify({ accessToken: polled.access_token, label }),
        }),
        "edge /cli/token",
      );
      const { token, login: who } = (await exchanged.json()) as { token: string; login: string };

      return { edge, token, login: who };
    }
    if (polled.error === "slow_down") interval += 5000;
    else if (polled.error === "access_denied") throw new Error("sign-in was denied");
    else if (polled.error !== "authorization_pending") {
      throw new Error(`GitHub sign-in failed: ${polled.error ?? "no token"}`);
    }
  }

  throw new Error("the sign-in code expired; run `lienzo login` again");
}
