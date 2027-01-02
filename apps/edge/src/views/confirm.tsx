import type { Child, FC } from "hono/jsx";
import { danger, quiet } from "./button.css.ts";
import * as styles from "./confirm.css.ts";

type Asked = {
  // A button with this id as its `popovertarget` asks the question.
  id: string;
  question: string;

  // What the button that goes on says, and the one that does not.
  yes: string;
  no: string;

  // Where the answer is posted. A page without one listens to the form.
  action?: string;

  // The branch the answer is about, sent with it.
  branch?: string;

  // What is lost.
  children?: Child;
};

// A question in front of something that cannot be undone.
export const Confirm: FC<Asked> = ({ id, question, yes, no, action, branch, children }) => (
  <form
    class={styles.confirm}
    id={id}
    popover="auto"
    method="post"
    action={action}
    aria-labelledby={`${id}-question`}
    data-enter="scale"
  >
    <h2 class={styles.question} id={`${id}-question`}>
      {question}
    </h2>
    <p class={styles.loss}>{children}</p>
    <div class={styles.answers}>
      <button class={quiet} type="button" popovertarget={id} popovertargetaction="hide" autofocus>
        {no}
      </button>
      <button class={danger} name={branch && "branch"} value={branch}>
        {yes}
      </button>
    </div>
  </form>
);
