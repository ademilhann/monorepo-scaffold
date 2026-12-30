import assert from "node:assert/strict";
import { test } from "node:test";
import { withProject, withTarget, withUnitValues, withValues } from "../lib/factory-file.mjs";
import { load } from "../vendor/js-yaml.mjs";

const factoryFile = `version: 1

product:
  name: sf
  title: SF Scaffold
  description: A monorepo
  # Root of every Kotlin package.
  package: com.sf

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
  assert.equal(load(text).product.package, "com.sf");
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

test("a unit gets its service without touching its neighbours", () => {
  const projects = [
    { name: "shop-api", stack: "go", path: "code/shop/shop-api", target: "rail" },
    { name: "shop-ui", stack: "react", path: "code/shop/shop-ui", apps: [{ key: "web", target: "rail" }, { key: "admin" }] },
  ];
  const before = projects.reduce(withProject, factoryFile);
  const withApi = withUnitValues(before, { project: "shop-api", app: "" }, { service_id: "s1", url: "https://api.shop.example" });
  const text = withUnitValues(withApi, { project: "shop-ui", app: "web" }, { service_id: "s2" });
  const [api, ui] = load(text).projects;
  assert.deepEqual(api, { ...projects[0], service_id: "s1", url: "https://api.shop.example" });
  assert.deepEqual(ui.apps, [{ key: "web", target: "rail", service_id: "s2" }, { key: "admin" }]);
  assert.match(text, /^# CI\/CD rules$/m);
  assert.throws(() => withUnitValues(text, { project: "other", app: "" }, { url: "x" }), /yourself/);
});

test("a project in one line gets its values too", () => {
  const text = factoryFile.replace("projects: []", "projects:\n  - { name: shop-api, stack: go }\n  - { name: shop-ui, stack: react, apps: [{ key: web }] }");
  const withApi = withUnitValues(text, { project: "shop-api", app: "" }, { target: "rail" });
  assert.deepEqual(load(withUnitValues(withApi, { project: "shop-ui", app: "web" }, { target: "rail" })).projects, [
    { name: "shop-api", stack: "go", target: "rail" },
    { name: "shop-ui", stack: "react", apps: [{ key: "web", target: "rail" }] },
  ]);
});
