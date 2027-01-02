import { createSignal, Show } from "solid-js";
import type { ImageData } from "../../../src/protocol.ts";
import { read } from "../api.ts";
import { AddImage } from "../images/AddImage.tsx";
import { Images } from "../images/Images.tsx";
import { Button } from "../parts/Button.tsx";
import { Field } from "../parts/Field.tsx";
import { TextField } from "../parts/TextField.tsx";
import { createAnswer } from "../state/lib/answer.ts";
import { apply, revision } from "../state/source/edits.ts";
import {
  fileName,
  keep,
  listImages,
  pictureUrl,
  type Picture as Shown,
} from "../state/source/images.ts";
import styles from "./Picture.module.css";

// The file an `<img>` shows, and the project's others to show in its place.
export function Picture(props: { at: string }) {
  const [isChoosing, setIsChoosing] = createSignal(false);
  const image = createAnswer(async () => {
    revision();
    const result = await read("image.get", { at: props.at });

    return result.ok ? (result.data as ImageData) : undefined;
  });
  const others = createAnswer(() => {
    revision();

    return isChoosing() ? listImages() : undefined;
  });

  function show(picture: Shown | undefined) {
    if (picture) void apply("image.set", { at: props.at, ...picture });
  }

  return (
    <Show when={image()}>
      {(image) => (
        <Field
          label="Image"
          aside={
            <Show when={!image().fixed}>
              <AddImage add={async (file) => show(await keep(file))} />
            </Show>
          }
        >
          <div class="flex items-center gap-2.5" data-picture>
            <Show when={image().file}>
              {(file) => <img class={styles.now} src={pictureUrl(file())} alt="" />}
            </Show>
            <span class="min-w-0 flex-1 truncate" title={image().file ?? undefined}>
              {image().file ? fileName(image().file!) : "Not a file of the project"}
            </span>
            <Show when={!image().fixed}>
              <Button
                aria-expanded={isChoosing() ? "true" : "false"}
                onClick={() => setIsChoosing((is) => !is)}
              >
                {isChoosing() ? "Done" : "Change"}
              </Button>
            </Show>
          </div>

          <Show when={image().fixed}>
            {(why) => <p class="mt-1.5 text-small text-muted">It stays: {why()}.</p>}
          </Show>
          <TextField
            name="alt"
            aria-label="Alternative text"
            title="For someone who cannot see the image. Leave it empty when the image only decorates."
            placeholder="Say what it shows"
            class="mt-2"
            value={image().alt ?? ""}
            onChange={(event) =>
              void apply("image.set", { at: props.at, alt: event.currentTarget.value })
            }
          />
          <Show when={isChoosing() && others()}>
            {(others) => (
              <div class={styles.others}>
                <Images
                  files={others().items}
                  chosen={image().file}
                  take={(file) => show({ file })}
                />
              </div>
            )}
          </Show>
        </Field>
      )}
    </Show>
  );
}
