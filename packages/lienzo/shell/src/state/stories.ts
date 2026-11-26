import { createSignal } from "solid-js";
import type { StoryData } from "../../../src/protocol.ts";
import { run } from "../api.ts";

const PREVIEW = "/iframe.html";

// The project's stories, once the server answers. A project without Storybook
// refuses story.list, and the list stays empty.
export const [stories, setStories] = createSignal<StoryData[]>([]);

void run("story.list", {}).then((result) => {
  if (result.ok) setStories(result.data as StoryData[]);
});

// Storybook's preview page draws one story alone, without its manager around it.
export function storyPath(id: string): string {
  return `${PREVIEW}?id=${encodeURIComponent(id)}&viewMode=story`;
}

// The story a frame's path draws, if it is a preview page.
export function storyAt(path: string): StoryData | undefined {
  const url = new URL(path, location.origin);
  if (url.pathname !== PREVIEW) return undefined;

  const id = url.searchParams.get("id");

  return stories().find((story) => story.id === id);
}
