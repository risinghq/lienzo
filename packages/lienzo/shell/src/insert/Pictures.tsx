import { refresh, Show } from "solid-js";
import { carryFrom } from "../canvas/carrying.ts";
import { AddImage } from "../images/AddImage.tsx";
import { Images } from "../images/Images.tsx";
import { Field } from "../parts/Field.tsx";
import { Problem } from "../parts/Problem.tsx";
import type { Answer } from "../state/lib/answer.ts";
import { keep } from "../state/source/images.ts";
import type { Listed } from "../state/lib/listed.ts";
import { imageItem } from "../state/gestures/moving.ts";
import { place } from "./place.ts";

const cargoOf = (file: string) => ({ item: imageItem(async () => ({ file })) });

function press(file: string, event: PointerEvent) {
  if (event.button !== 0) return;
  const cargo = cargoOf(file);
  carryFrom(event, event.currentTarget as HTMLElement, cargo, () => place(cargo));
}

// The images of the project, and a way to bring in another. `matches` is the
// search of the tab.
export function Pictures(props: {
  images: Answer<Listed<string>>;
  matches: (text: string) => boolean;
  isSearch: boolean;
}) {
  const found = () => (props.images()?.items ?? []).filter(props.matches);

  return (
    <>
      <Show when={props.images()?.problem}>
        {(why) => <Problem what="The images" why={why()} retry={() => refresh(props.images)} />}
      </Show>
      <Show when={props.images() && (found().length > 0 || !props.isSearch)}>
        <Field
          label="Images"
          isEmpty={found().length === 0}
          aside={<AddImage add={(file) => place({ item: imageItem(() => keep(file)) })} />}
        >
          <Images files={found()} press={press} take={(file) => place(cargoOf(file))} />
        </Field>
      </Show>
    </>
  );
}
