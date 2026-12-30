const BLOCK = /<!-- only: ([^>]*?) -->([\s\S]*?)<!-- \/only -->/g;
const OWN_LINES = /^<!-- only: ([^>]*?) -->\n([\s\S]*?\n)<!-- \/only -->\n/gm;
const LINE = /^.*<!-- line: ([^>]*?) -->.*\n?/gm;
const LINE_MARK = / ?<!-- line: [^>]*? -->/;
const CODE_LINE = /^.*(?:%%|#) line: (.+)\n?/gm;
const CODE_MARK = / *(?:%%|#) line: .+/;

const isMet = (condition, chosen) =>
  condition.split(",").some((alternative) =>
    alternative
      .trim()
      .split(/\s+and\s+/)
      .every((name) => (name.startsWith("not ") ? !chosen.has(name.slice("not ".length).trim()) : chosen.has(name))),
  );

export const conditionsIn = (text) =>
  [BLOCK, LINE, CODE_LINE].flatMap((pattern) => [...text.matchAll(pattern)].map(([, condition]) => condition)).flatMap((condition) => condition.split(/,| and /).map((name) => name.trim().replace(/^not /, "")));

export const onlyFor = (text, chosen) =>
  text
    .replace(OWN_LINES, (whole, condition, content) => (isMet(condition, chosen) ? content : ""))
    .replace(BLOCK, (whole, condition, content) => (isMet(condition, chosen) ? content : ""))
    .replace(LINE, (line, condition) => (isMet(condition, chosen) ? line.replace(LINE_MARK, "") : ""))
    .replace(CODE_LINE, (line, condition) => (isMet(condition, chosen) ? line.replace(CODE_MARK, "") : ""))
    .replace(/\n{3,}/g, "\n\n");
