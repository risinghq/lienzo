// Requests under this prefix reach a session container's control server on
// 8081; the rest reach the project's dev server on 8080. Apart from the
// container so the Worker can name it without loading the Container class.
export const CONTROL = "/_lienzo_control";

// The one request that starts a session's container.
export const START = `${CONTROL}/start`;

// Names the session on the edge's own requests, so its object knows which row
// of the registry is its own.
export const SESSION_ID = "x-lienzo-session";
