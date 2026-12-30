import { parseArgs } from "node:util";
import path from "node:path";
import { openAddress } from "../lib/open-address.mjs";
import { startPanel } from "../lib/panel-server.mjs";

const root = path.resolve(import.meta.dirname, "../..");
const { values: options } = parseArgs({ options: { port: { type: "string", default: "0" }, "no-open": { type: "boolean", default: false } } });

try {
  const panel = await startPanel(root, { port: Number(options.port) });
  console.log(`\n  The panel of this repository, only for this machine:\n\n    ${panel.address}\n\n  Ctrl-C closes it. The same in the terminal: make init, make init-doctor, make settings.\n`);
  if (!options["no-open"]) openAddress(panel.address);
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.once(signal, () => (panel.stop(), process.exit(0)));
} catch (error) {
  console.error(error.code === "EADDRINUSE" ? `Port ${options.port} is taken. Choose another one: make panel PORT=4321` : error.message);
  process.exitCode = 1;
}
