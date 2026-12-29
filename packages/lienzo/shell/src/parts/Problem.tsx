import { Button } from "./Button.tsx";

// Something that could not be read, in the place where it would be.
export function Problem(props: { what: string; why: string; retry: () => void }) {
  return (
    <div role="alert" class="grid justify-items-start gap-2 px-3 py-4">
      <p class="wrap-break-word">
        {props.what} could not be read. <span class="text-muted">{props.why}</span>
      </p>
      <Button onClick={() => props.retry()}>Try again</Button>
    </div>
  );
}
