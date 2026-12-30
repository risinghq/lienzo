type Text = { textContent: string | null };
type Link = Text & { href: string };
type Form = {
  dataset: Record<string, string | undefined>;
  elements: { namedItem(name: string): unknown };
  onsubmit: unknown;
};
type Submit = {
  submitter: {
    setAttribute(name: string, value: string): void;
    removeAttribute(name: string): void;
  } | null;
  preventDefault(): void;
};

// Runs in the session page's browser, not in the Worker. The page inlines the
// function's source, so it may use only its arguments.
export function propose(
  form: Form,
  said: Text & { append(node: Link): void },
  send: typeof fetch,
  makeLink: () => Link,
) {
  let isSending = false;

  form.onsubmit = async (event: Submit) => {
    event.preventDefault();
    if (isSending) return;

    const { id = "", base } = form.dataset;
    const { value: title } = form.elements.namedItem("title") as { value: string };

    isSending = true;
    event.submitter?.setAttribute("aria-busy", "true");
    said.textContent = "";
    try {
      const response = await send(`/sessions/${id}/proposal`, {
        method: "POST",
        body: JSON.stringify({ base, branch: `lienzo/${id.slice(0, 8)}`, title }),
      });
      if (!response.ok) {
        said.textContent = await response.text();
        return;
      }

      const { url } = (await response.json()) as { url: string };
      const link = makeLink();
      link.href = url;
      link.textContent = "Pull request opened";
      said.textContent = "";
      said.append(link);
    } catch {
      said.textContent = "The request did not reach lienzo. Try again.";
    } finally {
      isSending = false;
      event.submitter?.removeAttribute("aria-busy");
    }
  };
}
