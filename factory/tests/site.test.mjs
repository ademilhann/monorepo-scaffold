import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { found } from "../../site/search.js";
import { releaseOf } from "../../site/release.js";

const root = path.resolve(import.meta.dirname, "../..");
const site = path.join(root, "site");
const page = readFileSync(path.join(site, "index.html"), "utf8");
const readme = readFileSync(path.join(root, "README.md"), "utf8");
const PUBLISHED = "https://ademilhann.github.io/monorepo-scaffold/";
const IN_REPOSITORY = /https:\/\/github\.com\/ademilhann\/monorepo-scaffold\/blob\/main\/([^"#)\s]+)/g;

const localFilesIn = (html) =>
  [...html.matchAll(/(?:src|srcset|href|poster|content)="([^"]+)"/g)]
    .map(([, target]) => target.replace(PUBLISHED, ""))
    .filter((target) => /^[\w./-]+\.(css|js|svg|png|jpg|gif|mp4|woff2)$/.test(target));

test("every file the page and the readme show exists", () => {
  const missing = [
    ...localFilesIn(page).filter((file) => !existsSync(path.join(site, file))),
    ...localFilesIn(readme).filter((file) => !existsSync(path.join(root, file))),
    ...[...page.matchAll(IN_REPOSITORY)].map(([, file]) => file).filter((file) => !existsSync(path.join(root, file))),
  ];
  assert.ok(localFilesIn(page).length > 5);
  assert.deepEqual(missing, []);
});

test("every document the page links to exists", () => {
  const documents = [...page.matchAll(/href="(doc\/[^"#]+)\.html"/g)].map(([, file]) => (file === "doc/index" ? "doc/README" : file));
  assert.ok(documents.length > 2);
  assert.deepEqual(documents.filter((file) => !existsSync(path.join(root, `${file}.md`))), []);
});

test("the readme leads to documents that exist", () => {
  const documents = [...readme.matchAll(/\]\((doc\/[^)#]+)/g)].map(([, file]) => file);
  assert.ok(documents.length > 15);
  assert.deepEqual(documents.filter((file) => !existsSync(path.join(root, file))), []);
});

test("search wants every word and puts a title first", () => {
  const parts = [
    { title: "Release", heading: "By hand", text: "Deploy without GitHub" },
    { title: "Deploy", heading: "", text: "Places to deploy to" },
    { title: "Secrets", heading: "", text: "A token" },
  ];
  assert.deepEqual(found(parts, "deploy").map(({ title }) => title), ["Deploy", "Release"]);
  assert.deepEqual(found(parts, "deploy github").map(({ title }) => title), ["Release"]);
  assert.deepEqual(found(parts, " "), []);
});

test("a healthy release brings the day, a broken one goes back and stays night", () => {
  assert.equal(releaseOf("healthy").time, "day");
  assert.equal(releaseOf("healthy").stages.at(-1).sun, 1);
  assert.equal(releaseOf("broken").time, "night");
  assert.equal(releaseOf("broken").stages.at(-1).sun, 0);
  assert.equal(releaseOf("broken").stages.filter(({ isBad }) => isBad).length, 1);
});
