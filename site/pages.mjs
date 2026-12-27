import path from "node:path";
import { Marked } from "marked";
import { anchorOf, sectionsOf, withoutNavigation } from "../factory/lib/docs.mjs";

const REPOSITORY = "https://github.com/ademilhann/monorepo-scaffold";
const WORDS_PER_MINUTE = 220;
const NOTICE = /^\s*<p>\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/;
const NOTICE_NAMES = { NOTE: "Note", TIP: "Tip", IMPORTANT: "Important", WARNING: "Careful", CAUTION: "Careful" };

const escaped = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const isExternal = (href) => /^[a-z]+:/.test(href);
const htmlNameOf = (file) => file.replace(/^README\.md$/, "index.html").replace(/\.md(?=#|$)/, ".html");

const placeOf = (file, href) => {
  if (isExternal(href) || href.startsWith("#")) return href;
  const target = path.posix.normalize(path.posix.join("doc", path.posix.dirname(file), href));
  if (!target.startsWith("doc/")) return `${REPOSITORY}/blob/main/${target}`;
  return path.posix.relative(path.posix.dirname(file), htmlNameOf(target.slice("doc/".length))) || "index.html";
};

const codeBlock = ({ text, lang }) => {
  if (lang === "mermaid") {
    return `<figure class="diagram"><pre class="mermaid">${escaped(text)}</pre><button type="button" class="enlarge">Enlarge</button></figure>\n`;
  }
  const marked = escaped(text).replace(/(^|\s{2,})(#.*)$/gm, "$1<i>$2</i>");
  return `<div class="code"><pre tabindex="0"><code>${marked}</code></pre><button type="button" class="copy">Copy</button></div>\n`;
};

const rendererFor = (file) => ({
  code: codeBlock,
  heading({ tokens, depth, text }) {
    const id = anchorOf(text);
    const inner = this.parser.parseInline(tokens);
    return depth === 1 ? `<h1>${inner}</h1>\n` : `<h${depth} id="${id}">${inner} <a class="anchor" href="#${id}" aria-label="Link to this section">#</a></h${depth}>\n`;
  },
  link({ href, tokens }) {
    return `<a href="${escaped(placeOf(file, href))}">${this.parser.parseInline(tokens)}</a>`;
  },
  image({ href, text }) {
    return `<img src="${escaped(href)}" alt="${escaped(text)}" loading="lazy" />`;
  },
  blockquote({ tokens }) {
    const inner = this.parser.parse(tokens);
    const [, kind] = NOTICE.exec(inner) ?? [];
    if (!kind) return `<blockquote>${inner}</blockquote>\n`;
    return `<aside class="notice ${kind.toLowerCase()}"><strong>${NOTICE_NAMES[kind]}</strong>${inner.replace(NOTICE, "<p>")}</aside>\n`;
  },
});

const withWideTables = (html) => html.replaceAll("<table>", '<div class="table"><table>').replaceAll("</table>", "</table></div>");

const articleOf = (text, file) => withWideTables(new Marked({ renderer: rendererFor(file) }).parse(withoutNavigation(text)));

const headingsOf = (text) =>
  [...withoutNavigation(text).replace(/```[\s\S]*?```/g, "").matchAll(/^## (.+)$/gm)].map(([, title]) => ({
    title: title.replaceAll("`", ""),
    anchor: anchorOf(title),
  }));

const plain = (text) =>
  text
    .replace(/```mermaid[\s\S]*?```/g, " ")
    .replace(/\[(.+?)\]\(.*?\)/g, "$1")
    .replace(/\[![A-Z]+\]/g, " ")
    .replace(/[`*>|#]|-{3,}|<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const minutesOf = (text) => Math.max(1, Math.round(plain(withoutNavigation(text)).split(" ").length / WORDS_PER_MINUTE));
const minutesText = (minutes) => `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;

export const partsOf = ({ file, title, section, text }) =>
  withoutNavigation(text)
    .split(/^(?=## )/m)
    .map((part) => {
      const [, heading] = /^## (.+)$/m.exec(part) ?? [];
      const address = htmlNameOf(file) + (heading ? `#${anchorOf(heading)}` : "");
      return { address, title, section, heading: heading ? plain(heading) : "", text: plain(part.replace(/^#+ .+$/m, "")) };
    });

const menuOf = (contents, file, toRoot) =>
  sectionsOf(contents)
    .map(({ title, pages }) => {
      const entries = pages.map((page) => {
        const current = page.file === file ? ' aria-current="page"' : "";
        return `<li><a href="${toRoot}doc/${htmlNameOf(page.file)}"${current}>${escaped(page.title)}</a></li>`;
      });
      return `<h2>${escaped(title)}</h2><ul>${entries.join("")}</ul>`;
    })
    .join("\n");

const shell = ({ title, description, file, toRoot, menu, body, kind }) => `<!doctype html>
<html lang="en" data-root="${toRoot}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escaped(title)}</title>
    <meta name="description" content="${escaped(description)}" />
    <link rel="icon" href="${toRoot}images/icon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="${toRoot}doc.css" />
    <script type="module" src="${toRoot}doc.js"></script>
  </head>
  <body class="${kind}">
    <a class="skip" href="#text">Skip to the text</a>
    <header class="bar">
      <button type="button" class="menu-button" aria-expanded="false" aria-controls="menu">Contents</button>
      <a class="name" href="${toRoot}index.html"><span class="horizon" aria-hidden="true"><span></span></span>Monorepo Scaffold</a>
      <button type="button" class="search-button"><span>Search</span> <kbd>/</kbd></button>
      <button type="button" class="time" aria-label="Switch between day and night"></button>
      <a class="source" href="${REPOSITORY}">GitHub</a>
    </header>
    <nav class="menu" id="menu" aria-label="Documents"><a class="all" href="${toRoot}doc/index.html"${file === "README.md" ? ' aria-current="page"' : ""}>All documents</a>
${menu}</nav>
${body}
    <dialog class="search" aria-label="Search the documentation">
      <input type="search" placeholder="What are you looking for?" aria-label="Search" autocomplete="off" />
      <ol></ol>
      <p class="hint" role="status"></p>
    </dialog>
    <dialog class="large" aria-label="Diagram"><button type="button">Close</button><div></div></dialog>
  </body>
</html>
`;

const neighbour = (page, label, kind, toRoot) =>
  page ? `<a class="${kind}" href="${toRoot}doc/${htmlNameOf(page.file)}"><span>${label}</span><strong>${escaped(page.title)}</strong><em>${escaped(page.summary)}</em></a>` : "";

export const documentPage = (contents, pages, page) => {
  const at = pages.indexOf(page);
  const toRoot = "../".repeat(page.file.split("/").length);
  const headings = headingsOf(page.text);
  const outline = headings.length > 1
    ? `<nav class="outline" aria-label="On this page"><h2>On this page</h2><ul>${headings.map(({ title, anchor }) => `<li><a href="#${anchor}">${escaped(title)}</a></li>`).join("")}</ul></nav>`
    : "";
  return shell({
    title: `${page.title}, Monorepo Scaffold`,
    description: page.summary,
    file: page.file,
    toRoot,
    menu: menuOf(contents, page.file, toRoot),
    kind: "document",
    body: `    <main id="text">
      <article>
        <p class="place">${escaped(page.section)}, ${minutesText(minutesOf(page.text))}</p>
        ${articleOf(page.text, page.file)}
        <p class="edit"><a href="${REPOSITORY}/edit/main/doc/${page.file}">Improve this page</a></p>
      </article>
      ${outline}
      <nav class="onward" aria-label="Previous and next document">${neighbour(pages[at - 1], "Previous", "before", toRoot)}${neighbour(pages[at + 1], "Next", "next", toRoot)}</nav>
    </main>`,
  });
};

export const contentsPage = (contents, pages) => {
  const introduction = contents.slice(0, contents.indexOf("\n## Start"));
  const shelves = sectionsOf(contents).map(({ title, pages: entries }) => {
    const items = entries.map((entry) => {
      const { text } = pages.find(({ file }) => file === entry.file);
      return `<li><a href="${htmlNameOf(entry.file)}"><strong>${escaped(entry.title)}</strong><span>${escaped(entry.summary)}</span><small>${minutesText(minutesOf(text))}</small></a></li>`;
    });
    return `<section><h2 id="${anchorOf(title)}">${escaped(title)}</h2><ul>${items.join("")}</ul></section>`;
  });
  return shell({
    title: "Documentation, Monorepo Scaffold",
    description: "How the software factory works, what your part in it is, and every setting",
    file: "README.md",
    toRoot: "../",
    menu: menuOf(contents, "README.md", "../"),
    kind: "contents",
    body: `    <main id="text"><article>${articleOf(introduction, "README.md")}</article><div class="shelves">${shelves.join("\n")}</div></main>`,
  });
};
