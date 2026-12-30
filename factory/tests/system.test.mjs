import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { markPrograms } from "../lib/steps/finish.mjs";
import { asGroup, inOwnGroup, kindOf, startable, stopGroup } from "../lib/system.mjs";

const WINDOWS = { programs: [".exe", ".com"], scripts: ["", ".cmd", ".bat"] };
const there = (...files) => ({ ...WINDOWS, env: { PATH: ["one", "two"].join(path.delimiter) }, exists: (file) => files.map((name) => path.join(...name.split("/"))).includes(file) });

test("a program is found with its Windows ending", () => {
  assert.equal(kindOf("git", there("two/git.exe")), "program");
  assert.equal(kindOf("npm", there("one/npm.cmd")), "script");
  assert.equal(kindOf("npm", there("one/npm", "one/npm.cmd")), "script");
  assert.equal(kindOf("gh", there("one/git.exe")), "");
});

test("the first folder that has the command decides", () => {
  assert.equal(kindOf("gh", there("one/gh", "two/gh.exe")), "script");
  assert.equal(kindOf("gh", there("one/gh.exe", "two/gh")), "program");
});

test("a script goes through bash and keeps its arguments", () => {
  assert.deepEqual(startable("git", ["status"], "program"), ["git", ["status"]]);
  const [command, args] = startable("printf", ["%s|", "two words", 'a "quote"', "$HOME"], "script");
  assert.equal(execFileSync(command, args, { encoding: "utf8" }), 'two words|a "quote"|$HOME|');
});

test("what bash started in the background is stopped with it", async () => {
  const said = [];
  const child = spawn(...asGroup(["bash", "-c", `bash -c 'exec node -e "console.log(process.pid); setInterval(() => {}, 1000)"' & wait`]), { ...inOwnGroup, stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((resolve) => child.stdout.on("data", (part) => (said.push(part), resolve())));
  const isRunning = () => {
    try {
      return process.kill(Number(said.join("")), 0);
    } catch {
      return false;
    }
  };
  assert.equal(isRunning(), true);
  stopGroup(child.pid, "SIGTERM");
  for (let tries = 0; isRunning() && tries < 50; tries += 1) await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(isRunning(), false);
});

test("a program that is new in git can be started on every computer", () => {
  const root = mkdtempSync(path.join(tmpdir(), "marked-"));
  const git = (...args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8" });
  try {
    git("init", "--quiet");
    writeFileSync(path.join(root, "hook"), "#!/usr/bin/env bash\n");
    writeFileSync(path.join(root, "text"), "words\n");
    chmodSync(path.join(root, "hook"), 0o644);
    git("add", "--all");
    markPrograms(root);
    const modes = git("ls-files", "--stage").trim().split("\n").map((line) => [line.split("\t")[1], line.slice(0, 6)]);
    assert.deepEqual(modes, [["hook", "100755"], ["text", "100644"]]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
