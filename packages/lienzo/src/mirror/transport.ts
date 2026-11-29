import type { Packet } from "./wire.ts";

export const MIRROR_PATH = "/__lz/mirror";

export type Order = { watch: string } | { unwatch: string };

export type Delivery = { frame: string; packet: Packet };
