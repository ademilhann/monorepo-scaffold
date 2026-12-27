import path from "node:path";
import { loadConfig } from "../lib/config.mjs";
import { writeEnvFiles } from "../lib/local-env.mjs";

const root = path.resolve(import.meta.dirname, "../..");

for (const { file, created } of writeEnvFiles(root, loadConfig(root))) {
  console.log(created ? `created ${file}` : `kept your values in ${file}`);
}
