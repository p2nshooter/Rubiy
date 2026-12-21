// scripts/gen-init.mjs — jalankan sebelum deploy: node scripts/gen-init.mjs
import { readFileSync, writeFileSync } from "node:fs";
const sql = readFileSync("schema.sql", "utf8").replace(/--.*$/gm, "");
const stmts = sql.split(";").map((s) => s.trim()).filter(Boolean);
writeFileSync(
  "worker/db/schema.generated.js",
  "export const INIT_STATEMENTS = " + JSON.stringify(stmts, null, 2) + ";\n"
);
