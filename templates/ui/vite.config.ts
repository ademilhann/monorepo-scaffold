import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const APP = process.env.APP_TYPE ?? "web";
const PORT = Number(process.env.PORT || 5173);
const from = (folder: string): string => path.resolve(import.meta.dirname, folder);

if (!existsSync(from(`src/ui/${APP}/index.html`))) throw new Error(`src/ui/${APP} has no index.html`);

const releasedVersion = (): string => {
  const manifest = JSON.parse(readFileSync(from("package.json"), "utf8")) as Record<string, string>;
  return process.env.VERSION || manifest[`${APP}Version`];
};

const versionFile = (): Plugin => ({
  name: "version-file",
  generateBundle() {
    const source = JSON.stringify({ version: releasedVersion() });
    this.emitFile({ type: "asset", fileName: "version.json", source });
  },
});

export default defineConfig({
  root: from(`src/ui/${APP}`),
  envDir: import.meta.dirname,
  plugins: [react(), versionFile()],
  resolve: { alias: { "@shared": from("src/common"), "@di": from("src/di") } },
  server: { port: PORT, strictPort: true },
  build: { outDir: from(`dist/${APP}`), emptyOutDir: true },
});
