// Copies dialect packs from shared/dialects into the Flutter app's assets,
// so both server and client use the same source of truth.
import { cpSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "shared", "dialects");
const dest = join(root, "frontend", "assets", "dialects");

mkdirSync(dest, { recursive: true });
for (const file of readdirSync(src).filter((f) => f.endsWith(".json"))) {
  cpSync(join(src, file), join(dest, file));
  console.log(`synced ${file}`);
}
