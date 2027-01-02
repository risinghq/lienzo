import { flush } from "solid-js";
import { request } from "../../server.ts";
import { ask } from "../frames/bridge.ts";
import { frames } from "../frames/frames.ts";
import { layersOf, setLayers } from "../frames/layers.ts";
import { setNotice } from "../link/notice.ts";
import { selectedFrames, setSelected } from "../frames/selection.ts";

export async function enterFrame() {
  const id = selectedFrames().at(-1);
  if (!id) return;
  try {
    setLayers(id, await ask(id, "layers", {}));
    flush();
    const root = layersOf(id)[0];
    if (root && selectedFrames().includes(id)) setSelected(root.target);
  } catch {
    setNotice("The page is still loading. Try again when it is ready.");
  }
}

export async function saveFramePicture() {
  const frame = frames.find(({ id }) => id === selectedFrames()[0]);
  if (!frame) return;

  setNotice("Saving the frame as PNG…");
  try {
    const response = await request("frame-picture", {
      method: "POST",
      body: JSON.stringify({ frame: frame.id }),
    });
    if (!response.ok || !response.headers.get("content-type")?.startsWith("image/png")) {
      const result = (await response.json()) as { reason?: string };
      setNotice(result.reason ?? "Could not save the picture. Try again.");
      return;
    }

    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = url;
    link.download = `frame-${frame.width}x${frame.height}.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    setNotice("Frame PNG downloaded.");
  } catch {
    setNotice("Could not save the picture. Check the connection and try again.");
  }
}
