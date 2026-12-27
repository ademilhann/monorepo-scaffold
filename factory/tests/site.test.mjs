import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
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

test("a healthy release brings the day, a broken one goes back and stays night", () => {
  assert.equal(releaseOf("healthy").time, "day");
  assert.equal(releaseOf("healthy").stages.at(-1).sun, 1);
  assert.equal(releaseOf("broken").time, "night");
  assert.equal(releaseOf("broken").stages.at(-1).sun, 0);
  assert.equal(releaseOf("broken").stages.filter(({ isBad }) => isBad).length, 1);
});
