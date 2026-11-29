export type Source = "live" | "snapshot";

export const ROLE_PATH = "/__lz/role";

async function sourceOfFrames(): Promise<Source> {
  try {
    const response = await fetch(ROLE_PATH);
    if (!response.ok) return "live";
    const { role } = (await response.json()) as { role: string };

    return role === "viewer" ? "snapshot" : "live";
  } catch {
    return "live";
  }
}

export const source: Promise<Source> = sourceOfFrames();
