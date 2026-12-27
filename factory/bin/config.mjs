import path from "node:path";
import { loadConfig } from "../lib/config.mjs";

const root = path.resolve(import.meta.dirname, "../..");

try {
  process.stdout.write(`${JSON.stringify(loadConfig(root))}\n`);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
