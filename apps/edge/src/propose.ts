type Text = { textContent: string | null };
type Link = Text & { href: string };

// Runs in the session page's browser, not in the Worker. The page inlines the
// function's source, so it may use only its arguments.
export function propose(
  button: { dataset: Record<string, string | undefined>; onclick: unknown },
  said: Text & { append(node: Link): void },
  ask: (question: string) => string | null,
  send: typeof fetch,
  makeLink: () => Link,
) {
  button.onclick = async () => {
    const title = ask("Title of the pull request");
    if (!title) return;
    const { id = "", base } = button.dataset;
    const response = await send(`/sessions/${id}/proposal`, {
      method: "POST",
      body: JSON.stringify({ base, branch: `lienzo/${id.slice(0, 8)}`, title }),
    });
    said.textContent = "";
    if (!response.ok) {
      said.textContent = await response.text();
      return;
    }
    const { url } = (await response.json()) as { url: string };
    const link = makeLink();
    link.href = url;
    link.textContent = "Pull request opened";
    said.append(link);
  };
}
