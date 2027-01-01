import type http from "node:http";

// What Vite adds to the address of a module that changed: the time it did.
const CHANGED = /[?&]t=\d+(&|$)/;

// Long enough for the frames of a canvas, which all ask for a changed module at
// the same moment. Short, so that a page loaded later asks the server.
const REUSED = "private, max-age=5";

// Lets the frames of a canvas share one answer for a module that changed. Vite
// has the browser ask again for every use, and the browser asks for one address
// once at a time, so each frame waited a whole trip longer than the one before.
export function reuseChanged(request: http.IncomingMessage, response: http.ServerResponse) {
  if (!CHANGED.test(request.url ?? "")) return;

  const { setHeader } = response;
  response.setHeader = function (name, value) {
    const isCaching = name.toLowerCase() === "cache-control" && value === "no-cache";

    return setHeader.call(this, name, isCaching ? REUSED : value);
  };
}
