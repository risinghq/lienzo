const REVEALED = "revealed";
const COPIED_MS = 1600;

function revealOnView(elements: Element[]): void {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add(REVEALED);
        observer.unobserve(entry.target);
      }
    },
    { threshold: 0.4 },
  );
  for (const element of elements) observer.observe(element);
}

function bindCopy(button: HTMLButtonElement): void {
  const label = button.textContent;
  let timer: number | undefined;
  button.addEventListener("click", async () => {
    await navigator.clipboard.writeText(button.dataset.copy ?? "");
    button.textContent = "Copied";
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      button.textContent = label;
    }, COPIED_MS);
  });
}

revealOnView([...document.querySelectorAll("[data-reveal]")]);
for (const button of document.querySelectorAll<HTMLButtonElement>("button[data-copy]")) {
  bindCopy(button);
}
