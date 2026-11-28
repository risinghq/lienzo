import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";

type Scopes = Record<string, Record<string, string>>;
type Sealed = { iv: string; data: string };

const base64 = (bytes: ArrayBuffer | Uint8Array) =>
  Buffer.from(bytes as Uint8Array).toString("base64");

async function keyOf(encoded: string): Promise<CryptoKey> {
  const raw = Buffer.from(encoded, "base64");
  if (raw.length !== 32) throw new Error("LIENZO_CLOUD_KEY must be 32 bytes in base64");

  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

// The env values projects need, by scope, in one file encrypted with
// AES-256-GCM. Values go in and never come back out to a page: `get` is for
// the sandbox's env only.
export class Vault {
  private writing: Promise<void> = Promise.resolve();

  private constructor(
    private readonly file: string,
    private readonly key: CryptoKey,
    private readonly scopes: Scopes,
  ) {}

  static async open(file: string, encodedKey: string): Promise<Vault> {
    const key = await keyOf(encodedKey);
    const stored = Bun.file(file);
    if (!(await stored.exists())) return new Vault(file, key, {});

    const sealed = (await stored.json()) as Sealed;
    const plain = await crypto.subtle
      .decrypt(
        { name: "AES-GCM", iv: Buffer.from(sealed.iv, "base64") },
        key,
        Buffer.from(sealed.data, "base64"),
      )
      .catch(() => {
        throw new Error(`${file} does not open with LIENZO_CLOUD_KEY`);
      });

    return new Vault(file, key, JSON.parse(new TextDecoder().decode(plain)) as Scopes);
  }

  get(scope: string): Record<string, string> {
    return { ...this.scopes[scope] };
  }

  // Sets the values given in the scope, keeping the others, and resolves once
  // the file holds them.
  set(scope: string, values: Record<string, string>): Promise<void> {
    this.scopes[scope] = { ...this.scopes[scope], ...values };
    // One write at a time, each of the whole state, so the last one wins.
    const write = () => this.write();
    const done = this.writing.then(write, write);
    this.writing = done.catch(() => {});

    return done;
  }

  private async write(): Promise<void> {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const plain = new TextEncoder().encode(JSON.stringify(this.scopes));
    const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, this.key, plain);
    const sealed: Sealed = { iv: base64(iv), data: base64(data) };

    await mkdir(path.dirname(this.file), { recursive: true });
    const next = `${this.file}.next`;
    await writeFile(next, JSON.stringify(sealed), { mode: 0o600 });
    // A rename replaces the file whole, so a crash leaves the old one.
    await rename(next, this.file);
  }
}
