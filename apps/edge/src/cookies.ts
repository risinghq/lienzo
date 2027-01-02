const encoder = new TextEncoder();

const hex = (bytes: ArrayBuffer) =>
  [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");

async function mac(secret: string, text: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );

  return hex(await crypto.subtle.sign("HMAC", key, encoder.encode(text)));
}

// `value` and its expiry, signed so only this Worker can have made it.
export async function seal(
  secret: string,
  value: string,
  seconds: number,
  now = Date.now(),
): Promise<string> {
  const body = `${Math.floor(now / 1000) + seconds}.${btoa(value)}`;

  return `${body}.${await mac(secret, body)}`;
}

// The value inside `sealed`, or undefined when it is forged or expired.
export async function open(
  secret: string,
  sealed: string,
  now = Date.now(),
): Promise<string | undefined> {
  const [expires, value, signature] = sealed.split(".");
  if (!expires || !value || !signature) return undefined;
  if ((await mac(secret, `${expires}.${value}`)) !== signature) return undefined;
  if (Number(expires) * 1000 < now) return undefined;

  return atob(value);
}

// A path on this site, so a login cannot send a browser elsewhere.
export function localPath(next: string | null): string {
  return next && /^\/(?![/\\])/.test(next) ? next : "/";
}

export function cookieOf(request: Request, name: string): string | undefined {
  const pairs = (request.headers.get("cookie") ?? "").split(/;\s*/);
  const found = pairs.find((pair) => pair.startsWith(`${name}=`));

  return found?.slice(name.length + 1);
}
