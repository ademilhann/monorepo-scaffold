import path from "node:path";
import { rolesOf } from "../lib/agent-parts.mjs";
import { loadConfig } from "../lib/config.mjs";

const root = path.resolve(import.meta.dirname, "../..");
const [name] = process.argv.slice(2);

try {
  const role = rolesOf(root, loadConfig(root)).find(({ fields }) => fields.name === name);
  if (!role) throw new Error(`there is no agent "${name}", or agents.roles.${name}.enabled is false`);
  process.stdout.write(`${role.body}\n`);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
