import { observe } from "./observe.ts";

declare global {
  var __lzEmit: (packet: string) => void;
}

observe((packet) => globalThis.__lzEmit(JSON.stringify(packet)));
