// What `dev` passes to the process that serves a project's pages, in its
// environment. Code that runs under Node imports these too.

export const PROJECT = "LIENZO_PROJECT";
export const PORT = "LIENZO_PORT";

// Set when the process builds the project, not serves it. The preload then
// adds the stamping plugin to each build and starts no server.
export const BUILD = "LIENZO_BUILD";

// The address of the server in lienzo's own process that answers the canvas
// and its API, for a framework whose server runs under Node.
export const CANVAS = "LIENZO_CANVAS";

// The header that tells that server the scheme of the site a request was sent
// to, since every request reaches it over plain http.
export const SCHEME = "x-lienzo-scheme";

// The address of the socket `dev` hears the process that runs Vite on.
export const DEV = "LIENZO_DEV";

// Runs lienzo's own Vite entries. In a folder with nothing installed, Bun would
// otherwise take `vite` from its global cache, at a path the preload does not
// match, and that Vite would run without lienzo.
export const OWN_VITE = ["bun", "--no-install", "--no-orphans"];
