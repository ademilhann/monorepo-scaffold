import { spawn } from "node:child_process";

const OPENERS = { darwin: ["open"], win32: ["rundll32", "url.dll,FileProtocolHandler"] };
const USUAL = ["xdg-open"];

export const openAddress = (address) => {
  const [command, ...args] = OPENERS[process.platform] ?? USUAL;
  const opener = spawn(command, [...args, address], { stdio: "ignore", detached: true });
  opener.on("error", () => {});
  opener.unref();
};
