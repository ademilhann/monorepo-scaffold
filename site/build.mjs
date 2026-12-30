import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pagesOf } from "../factory/lib/docs.mjs";
import { onlyFor } from "../factory/lib/only.mjs";
import { contentsPage, documentPage, partsOf } from "./pages.mjs";

const site = import.meta.dirname;
const documents = path.resolve(site, "../doc");
const output = path.join(site, "dist");
const PUBLISHED = ["index.html", "style.css", "app.js", "release.js", "doc.css", "doc.js", "search.js", "fonts", "images", "media"];
const MERMAID = "node_modules/mermaid/dist";
const isNeeded = (file) => !file.endsWith(".map");

const write = (file, text) => {
  const place = path.join(output, file);
  mkdirSync(path.dirname(place), { recursive: true });
  writeFileSync(place, text);
};

rmSync(output, { recursive: true, force: true });
for (const file of PUBLISHED) cpSync(path.join(site, file), path.join(output, file), { recursive: true });
for (const part of ["mermaid.esm.min.mjs", "chunks/mermaid.esm.min"]) {
  cpSync(path.join(site, MERMAID, part), path.join(output, "mermaid", part), { recursive: true, filter: isNeeded });
}
cpSync(path.join(documents, "images"), path.join(output, "doc/images"), { recursive: true });

const EVERYTHING = { has: () => true };
const readDocument = (file) => onlyFor(readFileSync(path.join(documents, file), "utf8"), EVERYTHING);

const contents = readDocument("README.md");
const pages = pagesOf(contents).map((page) => ({ ...page, text: readDocument(page.file) }));

write("doc/index.html", contentsPage(contents, pages));
for (const page of pages) write(`doc/${page.file.replace(/\.md$/, ".html")}`, documentPage(contents, pages, page));
write("doc/search.json", JSON.stringify(pages.flatMap(partsOf)));

console.log(`${pages.length + 2} pages in ${path.relative(process.cwd(), output)}, ${readdirSync(output).length} entries`);
