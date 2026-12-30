const KEY = /^\s*(["']?)([\w.[\]-]+)\1:(?:\s|$)/;
const REMARK_OR_BLANK = /^\s*(#|$)/;
const ITEM = /^\s*- /;

const indentOf = (line) => /^ */.exec(line)[0].length;

const lineWithContent = (lines, at) => {
  const below = lines.findIndex((line, index) => index >= at && !REMARK_OR_BLANK.test(line));
  return below < 0 ? lines.length - 1 : below;
};

export const placeAt = (text, at) => {
  const lines = text.split("\n");
  const keys = [];
  let limit = Infinity;
  for (let index = lineWithContent(lines, at); index >= 0 && limit > 0; index -= 1) {
    const line = lines[index];
    if (REMARK_OR_BLANK.test(line)) continue;
    const indent = indentOf(line);
    if (ITEM.test(line)) {
      limit = Math.min(limit, indent + 1);
      continue;
    }
    const key = KEY.exec(line)?.[2];
    if (key === undefined || indent >= limit) continue;
    keys.unshift(key);
    limit = indent;
  }
  return keys.join(".");
};

export const lineOf = (text, path) => text.split("\n").findIndex((line, index) => KEY.test(line) && !ITEM.test(line) && placeAt(text, index) === path);
