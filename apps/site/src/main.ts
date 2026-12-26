const COPIED_MS = 1600;

function bindCopy(button: HTMLButtonElement): void {
  const command = button.querySelector("code")!;
  const label = button.querySelector("span")!;
  let timer: number | undefined;

  button.addEventListener("click", async () => {
    await navigator.clipboard.writeText(command.textContent);
    label.textContent = "Copied";

    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      label.textContent = "Copy";
    }, COPIED_MS);
  });
}

for (const button of document.querySelectorAll<HTMLButtonElement>(".command")) bindCopy(button);
