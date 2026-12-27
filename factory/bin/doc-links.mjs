import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pagesOf, withNavigation } from "../lib/docs.mjs";

const folder = path.resolve(import.meta.dirname, "../../doc");
const pages = pagesOf(readFileSync(path.join(folder, "README.md"), "utf8"));

for (const { file } of pages) {
  const place = path.join(folder, file);
  writeFileSync(place, withNavigation(readFileSync(place, "utf8"), pages, file));
}
console.log(`${pages.length} documents link to their neighbours.`);
