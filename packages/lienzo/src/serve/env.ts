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

// The message that asks the dev script to stop.
export const CLOSE = "lienzo:close";
