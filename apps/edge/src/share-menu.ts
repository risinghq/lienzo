type Asked = { role?: string; revoke?: string };

// Runs in the session page's browser, not in the Worker. The page inlines the
// function's source, so it may use only its arguments.
export function shareMenu(
  menu: { dataset: { id?: string }; onclick: unknown },
  said: { textContent: string | null },
  send: typeof fetch,
  copy: (text: string) => Promise<void>,
  // Shows a text to copy by hand, where the browser refuses the clipboard.
  show: (message: string, text: string) => unknown,
  sure: (question: string) => boolean,
  reload: () => void,
) {
  const post = (path: string, body = {}) =>
    send(`/hosts/${menu.dataset.id}/${path}`, { method: "POST", body: JSON.stringify(body) });

  menu.onclick = async (event: { target: { dataset?: Asked } }) => {
    const { role, revoke } = event.target.dataset ?? {};
    if (role === undefined && revoke === undefined) return;

    if (revoke !== undefined) {
      if (!sure("Every link and agent token you shared stops working. Revoke them?")) return;
      const revoked = await post("revoke");
      if (!revoked.ok) {
        said.textContent = await revoked.text();
        return;
      }
      // The canvas on this page was opened with one of those links.
      reload();
      return;
    }

    const answer = await post("link", { role });
    if (!answer.ok) {
      said.textContent = await answer.text();
      return;
    }
    const { link, mcp, token } = (await answer.json()) as Record<string, string>;
    const text =
      link ??
      `claude mcp add --transport http lienzo ${mcp} --header "Authorization: Bearer ${token}"`;
    try {
      await copy(text);
      said.textContent = link
        ? "Link copied. It works for 24 hours."
        : "Command copied. Its token works for 8 hours.";
    } catch {
      show("Copy this", text);
    }
  };
}
