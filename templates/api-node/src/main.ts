import manifest from "../package.json" with { type: "json" };
import { settingsFrom } from "./cs/setting/Settings.ts";
import { appOf } from "./di/app.ts";

const settings = settingsFrom(process.env, manifest.version);
const server = appOf(settings);

server.listen(settings.port, () => {
  console.log(`Hello World from sf-api ${settings.version} on http://localhost:${settings.port}`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => server.close());
}
