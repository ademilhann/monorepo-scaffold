import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { takeLatest } from "../lib/changes.mjs";

const place = mkdtempSync(path.join(tmpdir(), "changes-"));
after(() => rmSync(place, { recursive: true, force: true }));
const folder = (name) => path.join(place, name);

const git = (cwd, ...args) => {
  const { status, stdout, stderr } = spawnSync("git", ["-c", "user.name=a", "-c", "user.email=a@example.com", "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8" });
  assert.equal(status, 0, stderr);
  return stdout.trim();
};

const commit = (cwd, title) => {
  writeFileSync(path.join(cwd, `${title}.txt`), title);
  git(cwd, "add", "--all");
  git(cwd, "commit", "--quiet", "--message", title);
};

git(place, "init", "--quiet", "--bare", "--initial-branch", "main", "online");
git(place, "clone", "--quiet", "online", "mine");
git(folder("mine"), "switch", "--quiet", "--create", "main");
commit(folder("mine"), "first");
git(folder("mine"), "push", "--quiet", "origin", "main");
git(place, "clone", "--quiet", "online", "theirs");

test("the newest version arrives, also from another branch", () => {
  commit(folder("theirs"), "second");
  git(folder("theirs"), "push", "--quiet", "origin", "main");
  git(folder("mine"), "switch", "--quiet", "--create", "chore/a");
  assert.deepEqual(takeLatest(folder("mine"), "main"), { isNew: true, title: "second" });
  assert.equal(git(folder("mine"), "branch", "--show-current"), "main");
  assert.equal(takeLatest(folder("mine"), "main").isNew, false);
});

test("work that was never sent stops it", () => {
  writeFileSync(path.join(folder("mine"), "draft.txt"), "draft");
  assert.throws(() => takeLatest(folder("mine"), "main"), /not sent yet/);
  commit(folder("mine"), "third");
  assert.throws(() => takeLatest(folder("mine"), "main"), /never sent/);
  assert.equal(git(folder("mine"), "log", "-1", "--format=%s"), "third");
});
