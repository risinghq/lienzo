// The Nuxt module `dev` adds to a Nuxt app. Nitro serves a route with a cache
// rule from its cache, so the frame would show the page as it was before an
// edit. Nitro builds that cache from the route rules at startup and no
// request skips it, so the module removes the cache rules before Nitro
// starts.
type Rules = Record<string, Record<string, unknown>>;

type Nuxt = { hook(name: "nitro:config", run: (config: { routeRules?: Rules }) => void): void };

const CACHING = ["cache", "swr", "isr"];

export function uncached(rules: Rules = {}): Rules {
  return Object.fromEntries(
    Object.entries(rules).map(([route, rule]) => [
      route,
      Object.fromEntries(Object.entries(rule).filter(([key]) => !CACHING.includes(key))),
    ]),
  );
}

export function uncachedModule(_options: unknown, nuxt: Nuxt) {
  nuxt.hook("nitro:config", (config) => {
    config.routeRules = uncached(config.routeRules);
  });
}
