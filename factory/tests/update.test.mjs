import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { isWindows } from "../lib/system.mjs";
import { takeUpdate } from "../lib/update.mjs";

const folder = mkdtempSync(path.join(tmpdir(), "update-"));
after(() => rmSync(folder, { recursive: true }));

const LINES = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const textWith = (changes = {}) => `${LINES.map((line) => changes[line] ?? line).join("\n")}\n`;

const openRepository = (name) => {
  const root = mkdtempSync(path.join(folder, `${name}-`));
  const git = (...args) => execFileSync("git", ["-C", root, "-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { encoding: "utf8" }).trim();
  git("init", "--quiet", "--initial-branch=main");
  const save = (files) => {
    for (const [file, text] of Object.entries(files)) {
      const target = path.join(root, file);
      mkdirSync(path.dirname(target), { recursive: true });
      if (text === null) rmSync(target);
      else writeFileSync(target, text);
    }
    git("add", "--all");
    git("commit", "--quiet", "--message", "chore: save");
    return git("rev-parse", "HEAD");
  };
  return { root, git, save, read: (file) => readFileSync(path.join(root, file), "utf8"), has: (file) => existsSync(path.join(root, file)) };
};

const FIRST = {
  "factory/lib/a.mjs": textWith(),
  "factory/lib/old.mjs": textWith(),
  "factory/tests/site.test.mjs": "site\n",
  "factory.yml": textWith(),
  "README.md": "scaffold\n",
  "site/index.html": "site\n",
};

const PRODUCT = { "factory/lib/a.mjs": textWith(), "factory/lib/old.mjs": textWith(), "factory.yml": textWith({ one: "shop" }), "README.md": "shop\n" };

const start = ({ product = PRODUCT, next }) => {
  const scaffold = openRepository("scaffold");
  scaffold.save({ ...FIRST, "factory/lib/a.mjs": "before\n" });
  scaffold.save(FIRST);
  const latest = scaffold.save(next);
  const own = openRepository("product");
  own.save(product);
  return { scaffold, own, latest, update: () => takeUpdate(own.root, { source: scaffold.root, ref: "main" }) };
};

test("a newer scaffold comes in, and the changes of the product stay", () => {
  const { own, latest, update } = start({
    product: { ...PRODUCT, "factory/lib/a.mjs": textWith({ nine: "mine" }) },
    next: { "factory/lib/a.mjs": textWith({ one: "newer" }), "factory/lib/new.mjs": "new\n", "factory/lib/old.mjs": null, "factory.yml": textWith({ nine: "rule" }) },
  });
  const { changed, conflicts, branch } = update();
  assert.deepEqual(conflicts, []);
  assert.deepEqual(changed, ["factory.yml", "factory/lib/a.mjs", "factory/lib/new.mjs", "factory/lib/old.mjs"]);
  assert.equal(own.read("factory/lib/a.mjs"), textWith({ one: "newer", nine: "mine" }));
  assert.equal(own.read("factory.yml"), textWith({ one: "shop", nine: "rule" }));
  assert.equal(own.has("factory/lib/old.mjs"), false);
  assert.equal(own.read("factory/lib/new.mjs"), "new\n");
  assert.equal(own.git("branch", "--show-current"), branch);
  assert.match(branch, /^chore\/update-factory-/);
  assert.equal(JSON.parse(own.read("factory/scaffold.json")).commit, latest);
});

test("what belongs to the scaffold alone or to the product alone is left alone", () => {
  const { own, update } = start({
    next: { "README.md": "newer\n", "site/index.html": "newer\n", "factory/tests/site.test.mjs": "newer\n", "factory/lib/new.mjs": "new\n" },
  });
  assert.deepEqual(update().changed, ["factory/lib/new.mjs"]);
  assert.equal(own.read("README.md"), "shop\n");
  assert.equal(own.has("site/index.html"), false);
  assert.equal(own.has("factory/tests/site.test.mjs"), false);
});

test("the answers in factory.yml are the product's, only the rules below them are updated", () => {
  const fileWith = (name, rule) => `product:\n  name: ${name}\n\n# ${"-".repeat(96)}\n# CI/CD rules\n\nci:\n  ${rule}\n`;
  const { scaffold, own, update } = start({ product: { ...PRODUCT, "factory.yml": fileWith("shop", "old: 1") }, next: { "factory.yml": fileWith("sf", "old: 1") } });
  scaffold.save({ "factory.yml": fileWith("renamed", "newer: 2") });
  assert.deepEqual(update().conflicts, []);
  assert.equal(own.read("factory.yml"), fileWith("shop", "newer: 2"));
});

test("a line both sides changed is a conflict git knows about, so it cannot be committed by accident", () => {
  const { own, update } = start({
    product: { ...PRODUCT, "factory/lib/a.mjs": textWith({ five: "mine" }) },
    next: { "factory/lib/a.mjs": textWith({ five: "theirs" }) },
  });
  assert.deepEqual(update().conflicts, ["factory/lib/a.mjs"]);
  assert.match(own.read("factory/lib/a.mjs"), /<<<<<<<[^]*mine[^]*=======[^]*theirs[^]*>>>>>>>/);
  assert.match(own.git("status", "--porcelain"), /^UU factory\/lib\/a\.mjs$/m);
  assert.throws(() => own.git("commit", "--quiet", "--message", "chore: too early"));
});

test("a file the product changed is kept when the scaffold drops it, and the person is told", () => {
  const { own, update } = start({ product: { ...PRODUCT, "factory/lib/old.mjs": textWith({ one: "mine" }) }, next: { "factory/lib/old.mjs": null, "factory/lib/new.mjs": "new\n" } });
  assert.deepEqual(update().kept, ["factory/lib/old.mjs"]);
  assert.equal(own.read("factory/lib/old.mjs"), textWith({ one: "mine" }));
});

test("a file the product deleted does not come back", () => {
  const product = { "factory/lib/a.mjs": textWith(), "factory.yml": textWith({ one: "shop" }) };
  const { own, update } = start({ product, next: { "factory/lib/old.mjs": "newer\n", "factory/lib/new.mjs": "new\n" } });
  update();
  assert.equal(own.has("factory/lib/old.mjs"), false);
});

test("the second update starts from the first, and without news nothing changes", () => {
  const { scaffold, own, update } = start({ next: { "factory/lib/a.mjs": textWith({ one: "newer" }) } });
  update();
  own.save({});
  const before = own.git("rev-parse", "HEAD");
  assert.equal(update().isCurrent, true);
  assert.equal(own.git("rev-parse", "HEAD"), before);
  own.save({ "factory/lib/a.mjs": textWith({ one: "mine" }) });
  scaffold.save({ "factory/lib/a.mjs": textWith({ one: "newer", nine: "last" }) });
  assert.deepEqual(update().conflicts, []);
  assert.equal(own.read("factory/lib/a.mjs"), textWith({ one: "mine", nine: "last" }));
});

test("work that is not saved stops the update before it starts", () => {
  const { own, update } = start({ next: { "factory/lib/a.mjs": "newer\n" } });
  writeFileSync(path.join(own.root, "factory/lib/a.mjs"), "unsaved\n");
  assert.throws(update, /not in git/);
  assert.equal(own.read("factory/lib/a.mjs"), "unsaved\n");
  assert.equal(own.git("branch", "--show-current"), "main");
});

test("a script stays a script", { skip: isWindows && "Windows has no such right on a file; markPrograms gives it in git" }, () => {
  const { scaffold, own, update } = start({ next: { "scripts/a.sh": "#!/bin/sh\n" } });
  chmodSync(path.join(scaffold.root, "scripts/a.sh"), 0o755);
  scaffold.save({});
  update();
  assert.equal(statSync(path.join(own.root, "scripts/a.sh")).mode & 0o111, 0o111);
});
