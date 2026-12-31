import type http from "node:http";

// Headers by which a site forbids a frame to hold its page, as many real sites
// do. A content security policy also limits what a framed page may load.
const FORBIDS = new Set([
  "x-frame-options",
  "content-security-policy",
  "content-security-policy-report-only",
]);

const forbids = (name: unknown) => FORBIDS.has(String(name).toLowerCase());

type Headers = http.OutgoingHttpHeaders | http.OutgoingHttpHeader[];

function allowed(headers: Headers): Headers {
  if (!Array.isArray(headers)) {
    return Object.fromEntries(Object.entries(headers).filter(([name]) => !forbids(name)));
  }

  // Node takes pairs, or names and values in one flat list.
  if (Array.isArray(headers[0])) {
    return headers.filter((pair) => !forbids((pair as unknown as string[])[0]));
  }
  return headers.filter((_, index) => !forbids(headers[index - (index % 2)]));
}

// Lets the canvas, which shows the site's pages in frames, show this response.
// Only the server `lienzo dev` starts answers through here, never a build.
export function allowFraming(response: http.ServerResponse) {
  const { setHeader, appendHeader, writeHead } = response;

  response.setHeader = function (name, value) {
    return forbids(name) ? this : setHeader.call(this, name, value);
  };
  response.appendHeader = function (name, value) {
    return forbids(name) ? this : appendHeader.call(this, name, value);
  };
  response.writeHead = function (this: http.ServerResponse, status: number, ...rest: unknown[]) {
    const passed = rest.map((one) =>
      typeof one === "object" && one !== null ? allowed(one as Headers) : one,
    );

    return (writeHead as (...args: unknown[]) => http.ServerResponse).call(this, status, ...passed);
  } as typeof writeHead;
}
