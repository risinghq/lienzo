import { createPlace } from "../state/source/places.ts";

// The line an element stands on, for people to read.
export function Place(props: { at: string }) {
  const place = createPlace(() => props.at);

  return <>{place()}</>;
}
