import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { expandConfig, readStacks } from "../lib/config.mjs";
import { createProject } from "../lib/scaffold.mjs";

const source = path.resolve(import.meta.dirname, "../..");
const root = mkdtempSync(path.join(tmpdir(), "scaffold-"));
after(() => rmSync(root, { recursive: true }));
cpSync(path.join(source, "templates"), path.join(root, "templates"), {
  recursive: true,
  filter: (file) => !/\/(node_modules|target|dist|\.venv)$/.test(file),
});

const project = (name, stack, more = {}) => ({ name, stack, path: `code/shop/${name}`, ...more });
const raw = {
  product: { name: "shop", title: "Corner Shop", package: "org.corner" },
  projects: [
    project("shop-orders-api", "kotlin"),
    project("shop-hooks", "go"),
    project("shop-ui", "react", { apps: [{ key: "back-office" }, { key: "site" }] }),
    project("shop-app", "expo", { shares_with: "shop-ui" }),
    project("shop-alone", "expo"),
    project("shop-chat", "ai"),
    project("shop-portal", "requests"),
    project("shop-node", "node"),
    project("shop-python", "python"),
    project("shop-other", "custom"),
  ],
};
const config = expandConfig(raw, readStacks(source));
for (const one of config.projects) createProject(root, config, one);

const read = (file) => readFileSync(path.join(root, "code/shop", file), "utf8");
const everyFile = () =>
  readdirSync(path.join(root, "code"), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !/\.png$|package-lock\.json$/.test(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name));

test("nothing keeps the name of the scaffold", () => {
  const left = everyFile().filter((file) => {
    const text = `${file.slice(root.length)}\n${readFileSync(file, "utf8")}`;
    return /\bSF\b|\bsf-(api|ui|mobile|ai|requests|custom)\b|com[./]sf\b/.test(text);
  });
  assert.deepEqual(left, []);
});

test("a Kotlin project lives in its own package", () => {
  assert.match(read("shop-orders-api/src/main/kotlin/org/corner/orders_api/Application.kt"), /^package org\.corner\.orders_api$/m);
  assert.match(read("shop-orders-api/pom.xml"), /<groupId>org\.corner<\/groupId>/);
});

test("a UI project gets exactly the apps that were asked for", () => {
  assert.deepEqual(readdirSync(path.join(root, "code/shop/shop-ui/src/ui")).sort(), ["back-office", "site"]);
  assert.match(read("shop-ui/src/ui/back-office/pages/home/HomePage.tsx"), /export const HomePage[\s\S]*Corner Shop Back Office/);
  const manifest = JSON.parse(read("shop-ui/package.json"));
  assert.equal(manifest["back-officeVersion"], "0.1.0");
  assert.equal("webVersion" in manifest, false);
  assert.match(read("shop-ui/Makefile"), /^APP \?= back-office$/m);
});

test("a mobile project finds the kernel, or brings its own", () => {
  assert.match(read("shop-app/tsconfig.json"), /"\.\.\/shop-ui\/src\/common\/\*"/);
  assert.match(read("shop-alone/tsconfig.json"), /"\.\/shared\/\*"/);
  assert.ok(existsSync(path.join(root, "code/shop/shop-alone/shared/core/concurrency/StateFlow.ts")));
  assert.equal(existsSync(path.join(root, "code/shop/shop-alone/shared/ui/react")), false);
  assert.equal(JSON.parse(read("shop-app/app.json")).expo.ios.bundleIdentifier, "org.corner.app");
});

test("an existing folder is never written over", () => {
  assert.throws(() => createProject(root, config, config.projects[0]), /already exists/);
});
