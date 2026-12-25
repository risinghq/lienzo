// Runs before every test file. Notes and the ledger of a test's project go to a
// folder of this run, not to the user's own state folder.
import { afterAll } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const state = mkdtempSync(path.join(tmpdir(), "lienzo-state-"));
process.env.XDG_STATE_HOME = state;

afterAll(() => rmSync(state, { recursive: true, force: true }));
