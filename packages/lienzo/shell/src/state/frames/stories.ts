import { createSignal } from "solid-js";
import type { StoryData } from "../../../../src/protocol.ts";
import { run } from "../../api.ts";

const PREVIEW = "/iframe.html";

export const [stories, setStories] = createSignal<StoryData[]>([]);

void run("story.list", {}).then((result) => {
  if (result.ok) setStories(result.data as StoryData[]);
});

export function storyPath(id: string): string {
  return `${PREVIEW}?id=${encodeURIComponent(id)}&viewMode=story`;
}

export function storyAt(path: string): StoryData | undefined {
  const url = new URL(path, location.origin);
  if (url.pathname !== PREVIEW) return undefined;

  const id = url.searchParams.get("id");

  return stories().find((story) => story.id === id);
}
