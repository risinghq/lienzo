import type { Page, Request } from "playwright-core";

// What a page asks for, followed until `stop`.
export function requestsOf(page: Page) {
  const asked: URL[] = [];
  const waiting = new Set<Request>();
  let allAnswered = Promise.withResolvers<void>();

  function onAsk(request: Request) {
    if (waiting.size === 0) allAnswered = Promise.withResolvers();
    waiting.add(request);
    asked.push(new URL(request.url()));
  }

  function onAnswer(request: Request) {
    waiting.delete(request);
    if (waiting.size === 0) allAnswered.resolve();
  }

  page.on("request", onAsk);
  page.on("requestfinished", onAnswer);
  page.on("requestfailed", onAnswer);

  return {
    asked,
    answered: () => (waiting.size === 0 ? Promise.resolve() : allAnswered.promise),
    stop() {
      page.off("request", onAsk);
      page.off("requestfinished", onAnswer);
      page.off("requestfailed", onAnswer);
    },
  };
}

export type Requests = ReturnType<typeof requestsOf>;
