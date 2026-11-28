import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const migrations = join(import.meta.dir, "../migrations");

// Brings an empty local D1 to the schema the Worker expects, the way
// `wrangler d1 migrations apply` does.
export async function migrate(db: D1Database): Promise<void> {
  for (const file of readdirSync(migrations).sort()) {
    const sql = readFileSync(join(migrations, file), "utf8").replace(/^--.*$/gm, "");
    for (const statement of sql.split(";").filter((part) => part.trim() !== "")) {
      await db.prepare(statement).run();
    }
  }
}
