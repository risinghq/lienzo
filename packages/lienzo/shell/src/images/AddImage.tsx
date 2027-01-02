import { ImagePlus } from "lucide";
import { IconButton } from "../parts/IconButton.tsx";
import { ACCEPTED } from "../state/source/images.ts";

// Chooses an image of the person's own.
export function AddImage(props: { add: (file: File) => void }) {
  let input!: HTMLInputElement;

  function chosen() {
    const [file] = input.files ?? [];
    if (file) props.add(file);
    // Emptied, so that the same file can be chosen again.
    input.value = "";
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        name="image"
        aria-label="Image file"
        accept={ACCEPTED}
        hidden
        onChange={chosen}
      />
      <IconButton icon={ImagePlus} label="Add an image" onClick={() => input.click()} />
    </>
  );
}
