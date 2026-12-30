// The one way the shell reaches the server behind the canvas. A build that runs
// lienzo inside the page puts its own module in place of this one.
import { API } from "../../src/protocol.ts";

export const request = (route: string, init?: RequestInit): Promise<Response> =>
  fetch(API + route, init);

// Where the browser reads something the server keeps, such as a picture.
export const urlOf = (route: string) => API + route;

// What the server says without being asked, to the canvas of this id. A viewer
// hears only of the other people.
export const events = (canvas: string, isViewer: boolean): EventSource =>
  new EventSource(`${API}events?canvas=${canvas}${isViewer ? "&viewer" : ""}`);

// The address a frame loads to show a page of the project.
export const pageAt = (path: string) => path;
