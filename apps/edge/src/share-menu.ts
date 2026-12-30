type Pressed = {
  dataset?: { role?: string };
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
};

// Runs in the session page's browser, not in the Worker. The page inlines the
// function's source, so it may use only its arguments.
export function shareMenu(
  menu: { dataset: { id?: string }; onclick: unknown },
  // The question in front of revoking every link.
  revoke: { onsubmit: unknown; hidePopover(): void },
  said: { textContent: string | null },
  // Holds a text to copy by hand, where the browser refuses the clipboard.
  byHand: { hidden: boolean; value: string; select(): void },
  send: typeof fetch,
  copy: (text: string) => Promise<void>,
  reload: () => void,
) {
  let isBusy = false;

  const post = async (path: string, body: object, pressed: Pressed | null) => {
    if (isBusy) return;

    isBusy = true;
    pressed?.setAttribute("aria-busy", "true");
    said.textContent = "";
    byHand.hidden = true;
    try {
      const answer = await send(`/hosts/${menu.dataset.id}/${path}`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      if (answer.ok) return (await answer.json()) as Record<string, string>;
      said.textContent = await answer.text();
    } catch {
      said.textContent = "The request did not reach lienzo. Try again.";
    } finally {
      isBusy = false;
      pressed?.removeAttribute("aria-busy");
    }
  };

  menu.onclick = async ({ target }: { target: Pressed }) => {
    const role = target.dataset?.role;
    if (role === undefined) return;

    const answer = await post("link", { role }, target);
    if (!answer) return;

    const { link, mcp, token } = answer;
    const text =
      link ??
      `claude mcp add --transport http lienzo ${mcp} --header "Authorization: Bearer ${token}"`;
    try {
      await copy(text);
      said.textContent = link
        ? "Link copied. It works for 24 hours."
        : "Command copied. Its token works for 8 hours.";
    } catch {
      said.textContent = "The browser did not allow copying. Copy this text yourself:";
      byHand.value = text;
      byHand.hidden = false;
      byHand.select();
    }
  };

  revoke.onsubmit = async (event: { submitter: Pressed | null; preventDefault(): void }) => {
    event.preventDefault();

    // The canvas on this page was opened with one of those links.
    if (await post("revoke", {}, event.submitter)) return reload();

    // The question gives way to the menu under it, which says why.
    if (!isBusy) revoke.hidePopover();
  };
}
