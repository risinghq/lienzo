// These run in the browser, not in the Worker. A page inlines a function's
// source, so each may use only its arguments.

type Listen = (type: string, listener: (event: never) => void) => void;

type Form = { method: string; dataset: Record<string, string | undefined> };

type Element = {
  dataset: Record<string, string | undefined>;
  hidden: boolean;
  removeAttribute(name: string): void;
  setAttribute(name: string, value: string): void;
};

// Sends a form once: opening a canvas twice asks for two containers. A page the
// browser brings back from its history is let go again.
export function holdForms(
  listen: Listen,
  page: { querySelectorAll(selector: string): Iterable<Element> },
) {
  listen("submit", (event: { target: Form; submitter: Element | null; preventDefault(): void }) => {
    const { method, dataset } = event.target;
    if (method !== "post") return;
    if (dataset.pending !== undefined) return event.preventDefault();

    dataset.pending = "";
    event.submitter?.setAttribute("aria-busy", "true");
  });

  listen("pageshow", () => {
    for (const form of page.querySelectorAll("[data-pending]")) delete form.dataset.pending;
    for (const button of page.querySelectorAll("[aria-busy]")) button.removeAttribute("aria-busy");
  });
}

// Shows the rows whose name holds what is typed. When the server holds rows the
// page does not, Enter asks it; otherwise Enter has nothing to add.
export function filterRows(
  field: { value: string; form: { onsubmit: unknown }; oninput: unknown },
  rows: Iterable<Element>,
  none: { hidden: boolean },
  isWhole: boolean,
) {
  const filter = () => {
    const wanted = field.value.trim().toLowerCase();
    let shown = 0;
    for (const row of rows) {
      row.hidden = !row.dataset.name!.toLowerCase().includes(wanted);
      if (!row.hidden) shown++;
    }
    none.hidden = shown > 0;
  };

  field.oninput = filter;
  if (isWhole) field.form.onsubmit = () => false;
  filter();
}

// Starts the session's container and shows its canvas. A start that failed is
// shown by the same page.
export async function startCanvas(
  path: string,
  said: { textContent: string | null },
  send: typeof fetch,
  reload: () => void,
) {
  const answer = await send(path, { method: "POST" }).catch(() => undefined);
  if (answer?.ok) return reload();

  said.textContent = "The connection was lost. Reload the page to go on.";
}
