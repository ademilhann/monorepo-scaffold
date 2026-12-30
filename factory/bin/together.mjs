import { spawn } from "node:child_process";
import { keepTogether } from "../lib/system.mjs";

const NOT_STARTED = 127;
const [command, ...args] = process.argv.slice(2);

await keepTogether();
const child = spawn(command, args, { stdio: "inherit", windowsHide: true });
child.on("error", ({ message }) => {
  console.error(message);
  process.exit(NOT_STARTED);
});
child.on("exit", (status) => process.exit(status ?? 1));
