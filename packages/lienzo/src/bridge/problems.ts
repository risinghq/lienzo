import { BASE } from "../protocol.ts";

const MOST_LINES = 12;

const isOwn = (address: string) => URL.parse(address, location.href)?.pathname.startsWith(BASE);

function textOf(value: unknown): string {
  if (value instanceof Error) {
    const { name, message, stack = "" } = value;
    const said = `${name}: ${message}`;
    // Chrome puts the message at the top of the stack, and other browsers do not.
    const whole = stack.startsWith(name) ? stack : `${said}\n${stack}`;

    return whole.split("\n").slice(0, MOST_LINES).join("\n");
  }
  if (typeof value !== "object" || value === null) return String(value);

  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return Object.prototype.toString.call(value);
  }
}

// What the console shows for the arguments, which can start with a text that
// has places for the ones after it.
function consoleText([first, ...rest]: unknown[]): string {
  if (typeof first !== "string") return [first, ...rest].map(textOf).join(" ");

  const filled = first.replace(/%([sdifoOc%])/g, (place, kind: string) => {
    if (kind === "%") return "%";
    if (rest.length === 0) return place;
    const value = rest.shift();

    return kind === "c" ? "" : textOf(value);
  });

  return [filled, ...rest.map(textOf)].join(" ").trim();
}

const addressOf = (address: string) => {
  const url = URL.parse(address, location.href);

  return url?.origin === location.origin ? url.pathname + url.search : address;
};

// Tells each thing that goes wrong on the page, in words a person can act on.
export function hearProblems(tell: (text: string) => void) {
  addEventListener(
    "error",
    (event) => {
      if (event instanceof ErrorEvent) return tell(textOf(event.error ?? event.message));

      // The browser says no status for a file of another site. One of this site
      // comes with its answer below.
      const { target } = event;
      if (!(target instanceof Element)) return;
      const address = target.getAttribute("src") ?? target.getAttribute("href") ?? "";
      if (URL.parse(address, location.href)?.origin === location.origin) return;

      tell(`${target.localName} did not load: ${address}`);
    },
    true,
  );

  window.addEventListener("unhandledrejection", ({ reason }) =>
    tell(`Unhandled: ${textOf(reason)}`),
  );

  document.addEventListener("securitypolicyviolation", ({ blockedURI, effectiveDirective }) => {
    if (!isOwn(blockedURI)) {
      tell(`The page's security policy blocked ${blockedURI} (${effectiveDirective}).`);
    }
  });

  const { error } = console;
  console.error = (...said: unknown[]) => {
    error.apply(console, said);
    tell(consoleText(said));
  };

  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as PerformanceResourceTiming[]) {
      if (entry.responseStatus >= 400 && !isOwn(entry.name)) {
        tell(`${addressOf(entry.name)} answered ${entry.responseStatus}.`);
      }
    }
  }).observe({ type: "resource", buffered: true });
}
