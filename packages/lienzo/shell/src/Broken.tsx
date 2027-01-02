import { onSettled } from "solid-js";
import { Button } from "./parts/Button.tsx";
import { canvasFailed } from "./state/link/problems.ts";

// What stands in for the canvas when drawing it fails. Edits are in the files
// already, so nothing is lost by loading it again.
export function Broken(props: { why: unknown }) {
  onSettled(() => {
    console.error(props.why);
    canvasFailed(props.why);
  });

  return (
    <main class="grid h-dvh place-content-center gap-3 p-6 text-center">
      <h1 class="font-medium">The canvas stopped</h1>
      <p class="text-muted">Your edits are saved in the code. Load the canvas again to go on.</p>
      <Button main class="justify-self-center" onClick={() => location.reload()}>
        Load it again
      </Button>
    </main>
  );
}
