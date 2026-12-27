import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const CONTENTS = "README.md";
const WRITTEN_BY_AGENTS = /^(changelog|superpowers)\//;
const SECTION = /^## (.+)$/;
const ENTRY = /^- \[(.+?)\]\((.+?)\)(?:: (.+))?$/;
const TRAIL = /^\[Documentation\]\([^)]*\) \/ .*\n\n/;
const NEIGHBOURS = /\n---\n\n[^\n]*\[All documents\]\([^)]*\)[^\n]*\n$/;
const CODE = /```[\s\S]*?```|`[^`\n]*`/g;
const LINK = /\]\(([^)\s]+)\)/g;
const HEADING = /^#{1,6} (.+)$/gm;

export const sectionsOf = (contents) =>
  contents.split("\n").reduce((sections, line) => {
    const [, title] = SECTION.exec(line) ?? [];
    if (title) return [...sections, { title, pages: [] }];
    const [, name, file, summary = ""] = ENTRY.exec(line) ?? [];
    if (file) sections.at(-1).pages.push({ title: name, file, summary, section: sections.at(-1).title });
    return sections;
  }, []).filter(({ pages }) => pages.length > 0);

export const pagesOf = (contents) => sectionsOf(contents).flatMap(({ pages }) => pages);

export const isRead = (file) => file !== CONTENTS && !WRITTEN_BY_AGENTS.test(file);

export const withoutNavigation = (text) => text.replace(TRAIL, "").replace(NEIGHBOURS, "\n").trimEnd() + "\n";

export const withNavigation = (text, pages, file) => {
  const at = pages.findIndex((page) => page.file === file);
  const to = (target) => path.posix.relative(path.posix.dirname(file), target);
  const linkTo = (label, page) => (page ? [`[${label}: ${page.title}](${to(page.file)})`] : []);
  const neighbours = [
    ...linkTo("Previous", pages[at - 1]),
    `[All documents](${to(CONTENTS)})`,
    ...linkTo("Next", pages[at + 1]),
  ].join(" · ");
  const trail = `[Documentation](${to(CONTENTS)}) / ${pages[at].section}`;
  return `${trail}\n\n${withoutNavigation(text)}\n---\n\n${neighbours}\n`;
};

export const anchorOf = (heading) =>
  heading
    .replace(/\[(.+?)\]\(.*?\)/g, "$1")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replaceAll(" ", "-");

const anchorsIn = (text) => [...text.replace(/```[\s\S]*?```/g, "").matchAll(HEADING)].map(([, heading]) => anchorOf(heading));

export const brokenLinksIn = (folder, file) => {
  const text = readFileSync(path.join(folder, file), "utf8");
  return [...text.replace(CODE, "").matchAll(LINK)]
    .map(([, target]) => target)
    .filter((target) => !/^[a-z]+:/.test(target))
    .filter((target) => {
      const [name, anchor] = target.split("#");
      const place = name ? path.join(folder, path.dirname(file), name) : path.join(folder, file);
      return !existsSync(place) || (anchor && !anchorsIn(readFileSync(place, "utf8")).includes(anchor));
    });
};
