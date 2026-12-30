import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { anchorOf, brokenLinksIn, isRead, pagesOf, sectionsOf, withNavigation, withoutNavigation } from "../lib/docs.mjs";

const folder = path.resolve(import.meta.dirname, "../../doc");
const read = (file) => readFileSync(path.join(folder, file), "utf8");
const files = readdirSync(folder, { recursive: true }).map((file) => file.split(path.sep).join("/")).filter((file) => file.endsWith(".md"));
const pages = pagesOf(read("README.md"));

const contents = "# Docs\n\n## Start\n\n- [One](start/one.md): the first\n\n## Guides\n\n- [Two](guide/two.md)\n";

test("the table of contents gives the sections and the order", () => {
  assert.deepEqual(sectionsOf(contents).map(({ title }) => title), ["Start", "Guides"]);
  assert.deepEqual(pagesOf(contents)[0], { title: "One", file: "start/one.md", summary: "the first", section: "Start" });
});

test("a document links to its neighbours, and doing it twice changes nothing", () => {
  const once = withNavigation("# One\n\nText.\n", pagesOf(contents), "start/one.md");
  assert.equal(
    once,
    "[Documentation](../README.md) / Start\n\n# One\n\nText.\n\n---\n\n[All documents](../README.md) · [Next: Two](../guide/two.md)\n",
  );
  assert.equal(withNavigation(once, pagesOf(contents), "start/one.md"), once);
  assert.equal(withoutNavigation(once), "# One\n\nText.\n");
});

test("an anchor is what GitHub makes of a heading", () => {
  assert.equal(anchorOf("What's `new` in [2.0](x.md)?"), "whats-new-in-20");
});

test("every document is in doc/README.md", () => {
  const listed = new Set(pages.map(({ file }) => file));
  assert.deepEqual(files.filter((file) => isRead(file) && !listed.has(file)), []);
});

test("every link between documents leads somewhere", () => {
  const broken = files.filter((file) => isRead(file) || file === "README.md").flatMap((file) => brokenLinksIn(folder, file).map((link) => `${file}: ${link}`));
  assert.deepEqual(broken, []);
});

test("every document knows its neighbours; make doc-links writes them", () => {
  const stale = pages.filter(({ file }) => withNavigation(read(file), pages, file) !== read(file)).map(({ file }) => file);
  assert.deepEqual(stale, []);
});
