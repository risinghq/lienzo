import { ROLE } from "../../../src/protocol.ts";

export type Source = "live" | "snapshot";

async function sourceOfFrames(): Promise<Source> {
  try {
    const response = await fetch(ROLE);
    if (!response.ok) return "live";
    const { role } = (await response.json()) as { role: string };

    return role === "viewer" ? "snapshot" : "live";
  } catch {
    return "live";
  }
}

export const source: Source = await sourceOfFrames();
