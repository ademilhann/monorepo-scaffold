import assert from "node:assert/strict";
import { test } from "node:test";
import { withProject, withTarget, withValues } from "../lib/factory-file.mjs";
import { load } from "../vendor/js-yaml.mjs";

const factoryFile = `version: 1

product:
  name: ms
  title: Monorepo Scaffold
  description: A monorepo
  # Root of every Kotlin package.
  package: com.ms

targets: {}

projects: []

# ---------------
# CI/CD rules
# ---------------

ci:
  runners:
    default: ubuntu-latest
`;

test("a value is replaced in place and every comment stays", () => {
  const text = withValues(factoryFile, "product", { name: "shop", title: "Shop: the app", description: "" });
  assert.equal(load(text).product.title, "Shop: the app");
  assert.equal(load(text).product.package, "com.ms");
  assert.equal(text.split("\n").length, factoryFile.split("\n").length);
  assert.match(text, /# Root of every Kotlin package/);
});

test("a word that yaml reads as something else is quoted", () => {
  assert.equal(load(withValues(factoryFile, "product", { name: "no" })).product.name, "no");
  assert.equal(load(withValues(factoryFile, "product", { name: "1.0" })).product.name, "1.0");
});

test("projects and targets are added one after the other", () => {
  const apps = [{ key: "web", url: "https://web.example" }];
  const text = [
    (known) => withTarget(known, "production", { provider: "kubernetes", namespace: "shop", domain: "" }),
    (known) => withTarget(known, "rail", { provider: "railway", environment_id: "1" }),
    (known) => withProject(known, { name: "shop-api", stack: "go" }),
    (known) => withProject(known, { name: "shop-ui", stack: "react", apps }),
  ].reduce((known, add) => add(known), factoryFile);
  const { targets, projects, ci } = load(text);
  assert.deepEqual(Object.keys(targets), ["production", "rail"]);
  assert.equal("domain" in targets.production, false);
  assert.equal(targets.rail.environment_id, "1");
  assert.deepEqual(projects, [
    { name: "shop-api", stack: "go" },
    { name: "shop-ui", stack: "react", apps },
  ]);
  assert.deepEqual(ci, load(factoryFile).ci);
});
