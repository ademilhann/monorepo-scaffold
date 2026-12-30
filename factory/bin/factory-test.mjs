import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { unpack } from "../lib/parts.mjs";

const root = path.resolve(import.meta.dirname, "../..");
const TESTED = ["factory", "scripts", "make", "doc", "Makefile", "make.cmd", "AGENTS.md", "README.md", ".githooks", ".gitignore", "factory.yml"];
const AT_ONCE = "4";

const folder = mkdtempSync(path.join(tmpdir(), "factory-test-"));
try {
  for (const place of TESTED) cpSync(path.join(root, place), path.join(folder, place), { recursive: true });
  unpack(root, folder);
  spawnSync("git", ["init", "--quiet", folder]);
  process.exitCode = spawnSync("make", ["-C", folder, "-k", "-j", AT_ONCE, "factory-test"], { stdio: "inherit" }).status ?? 1;
} finally {
  rmSync(folder, { recursive: true, force: true });
}
