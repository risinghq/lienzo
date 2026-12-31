import { primary, quiet } from "./button.css.ts";
import * as styles from "./opening.css.ts";
import { showCard } from "./opening.tsx";

type Join = { login: string; link: string; canvas: string };

export const showJoin = ({ login, link, canvas }: Join) =>
  showCard({
    title: `Join the canvas as @${login}?`,
    children: (
      <>
        <p class={styles.text}>
          The project on the canvas and the people there see your GitHub name. They get no access to
          your account.
        </p>
        <div class={styles.actions}>
          <a class={primary} href={link}>
            Join as @{login}
          </a>
          <a class={quiet} href={canvas}>
            Stay a guest
          </a>
        </div>
      </>
    ),
  });

export const showExpired = () =>
  showCard(
    {
      title: "The sign-in took too long",
      children: (
        <p class={styles.text}>Go back to the canvas and press "Sign in with GitHub" again.</p>
      ),
    },
    403,
  );
