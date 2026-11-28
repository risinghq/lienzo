#!/usr/bin/env bun
import { cloud } from "./app.ts";
import { dockerDriver } from "./docker.ts";
import { github } from "./github.ts";
import type { Tunnel } from "./proxy.ts";
import { Sessions } from "./sessions.ts";

function need(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`lienzo cloud needs ${name} set`);

  return value;
}

const origin = need("LIENZO_CLOUD_URL").replace(/\/+$/, "");
const port = Number(process.env.LIENZO_CLOUD_PORT ?? 8787);
const image = process.env.LIENZO_IMAGE ?? "lienzo";
const limit = Number(process.env.LIENZO_CLOUD_SESSIONS ?? 4);

const driver = dockerDriver(image);
// Sessions live in memory, so a sandbox left by an earlier run has none.
await driver.clear();
const sessions = new Sessions(driver, limit);
const app = cloud(
  origin,
  github({
    clientId: need("GITHUB_CLIENT_ID"),
    clientSecret: need("GITHUB_CLIENT_SECRET"),
    callback: `${origin}/_cloud/callback`,
  }),
  sessions,
);

const server = Bun.serve<Tunnel>({ port, fetch: app.fetch, websocket: app.websocket });
console.log(`lienzo cloud  ${origin}/_cloud/  (listening on ${server.port})`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    await sessions.stopAll();
    process.exit(0);
  });
}
