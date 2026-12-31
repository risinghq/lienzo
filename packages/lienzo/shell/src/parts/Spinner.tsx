import styles from "./Spinner.module.css";

// Turns while something works. The text beside it says what does.
//
// The Spinner of the ui package comes with the sheets of its tables, code
// blocks and buttons.
export function Spinner() {
  return <span class={styles.spinner} aria-hidden="true" />;
}
