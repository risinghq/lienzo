// How long a hot update may take to bring what the source says now.
export const LANDING_MS = 2000;

// A text the page shows before its framework has drawn it. The framework writes
// only what changed since it last drew, so one that hears of the edit and of
// its undo together writes nothing, and the page would keep the new text.
export function showAhead(node: Text, text: string) {
  const drawn = node.data;
  let isRedrawn = false;
  node.data = text;

  const watch = new MutationObserver(() => {
    isRedrawn = true;
    watch.disconnect();
  });
  watch.observe(node, { characterData: true });

  return {
    // Puts back what the framework last drew, unless it has drawn since.
    back() {
      watch.disconnect();
      if (!isRedrawn) node.data = drawn;
    },
  };
}
