import type { FC } from "hono/jsx";
import { primary, quiet } from "./button.css.ts";
import * as styles from "./opening.css.ts";
import { showCard } from "./opening.tsx";

// The pages a sign-in ends on when it does not end where the person was going.

const Again: FC = () => (
  <div class={styles.actions}>
    <a class={primary} href="/_cloud/login?next=/app">
      Sign in again
    </a>
    <a class={quiet} href="/">
      Back to lienzo
    </a>
  </div>
);

export const showUnfinished = () =>
  showCard(
    {
      title: "The sign-in did not finish",
      children: (
        <>
          <p class={styles.text}>It was cancelled on GitHub, or it took longer than ten minutes.</p>
          <Again />
        </>
      ),
    },
    400,
  );

export const showNoAnswer = () =>
  showCard(
    {
      title: "GitHub did not answer",
      children: (
        <>
          <p class={styles.text}>You are not signed in. Nothing else changed.</p>
          <Again />
        </>
      ),
    },
    502,
  );

// A person the service is not open to. The same tool runs on their own machine.
export const showNotOpen = (login: string) =>
  showCard(
    {
      title: "Hosted lienzo is not open to everyone yet",
      children: (
        <>
          <p class={styles.text}>
            @{login} is not on the team that uses it. On your own machine lienzo is open to anyone,
            with the same canvas.
          </p>
          <div class={styles.actions}>
            <a class={primary} href="/start">
              Run it on your machine
            </a>
            <a class={quiet} href="/">
              Back to lienzo
            </a>
          </div>
        </>
      ),
    },
    403,
  );
