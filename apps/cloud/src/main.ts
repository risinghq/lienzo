#!/usr/bin/env bun
import os from "node:os";
import path from "node:path";
import { cloud } from "./app.ts";
import { dockerDriver } from "./docker.ts";
import { github } from "./github.ts";
import type { Tunnel } from "./proxy.ts";
import { Sessions } from "./sessions.ts";
import { Vault } from "./vault.ts";

function need(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`lienzo cloud needs ${name} set`);

  return value;
}

const origin = need("LIENZO_CLOUD_URL").replace(/\/+$/, "");
const port = Number(process.env.LIENZO_CLOUD_PORT ?? 8787);
const image = process.env.LIENZO_IMAGE ?? "lienzo";
const limit = Number(process.env.LIENZO_CLOUD_SESSIONS ?? 4);
const data = process.env.XDG_DATA_HOME ?? path.join(os.homedir(), ".local/share");
const values = process.env.LIENZO_CLOUD_VALUES ?? path.join(data, "lienzo-cloud/values.json");
const vault = await Vault.open(values, need("LIENZO_CLOUD_KEY"));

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
  vault,
);

const server = Bun.serve<Tunnel>({ port, fetch: app.fetch, websocket: app.websocket });
console.log(`lienzo cloud  ${origin}/_cloud/  (listening on ${server.port})`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    await sessions.stopAll();
    process.exit(0);
  });
}
