import { isDeepStrictEqual } from "node:util";
import { load } from "../vendor/js-yaml.mjs";
import { flow } from "./flow.mjs";

const STEP = 2;
const COMMENT = /^\s*#/;
const ITEM = /^\s*- /;

const isMap = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isPlainList = (value) => Array.isArray(value) && value.every((item) => typeof item !== "object");
const isBlank = (line) => line.trim() === "";
const indentOf = (line) => /^ */.exec(line)[0].length;

export const valueAt = (raw, keys) => keys.reduce((value, key) => value?.[key], raw);

export const withValueAt = (raw, [key, ...rest], value) => {
  const { [key]: before, ...others } = isMap(raw) ? raw : {};
  const after = rest.length > 0 ? withValueAt(before, rest, value) : value;
  if (after === undefined) return others;
  return Object.fromEntries([...Object.keys(isMap(raw) ? raw : {}), key].map((name) => [name, name === key ? after : others[name]]));
};

const endOf = (lines, start, limit, indent) => {
  const isOutside = (line) => !isBlank(line) && (indentOf(line) < indent || (indentOf(line) === indent && !ITEM.test(line)));
  const next = lines.findIndex((line, index) => index > start && index < limit && isOutside(line));
  let end = next < 0 ? limit : next;
  while (end > start + 1 && isBlank(lines[end - 1])) end -= 1;
  return end;
};

const entryOf = (lines, { start, end, indent }, key) => {
  const opening = `${" ".repeat(indent)}${key}:`;
  const at = lines.findIndex((line, index) => index > start && index < end && line.startsWith(opening) && /^(\s|$)/.test(line.slice(opening.length)));
  if (at < 0) return undefined;
  const rest = lines[at].slice(opening.length).trim();
  return { start: at, end: endOf(lines, at, end, indent), indent: indent + STEP, isInline: rest !== "" && !rest.startsWith("#") };
};

const remarkOf = (line) => {
  const [, remark] = /^[^"'#]*?\S(\s+#.*)$/.exec(line) ?? [];
  return remark ?? "";
};

const lineFor = (indent, key, value, remark = "") => `${" ".repeat(indent)}${key}: ${flow(value)}${remark}`;

const commentsAbove = (lines, at, start) => {
  let first = at;
  while (first - 1 > start && COMMENT.test(lines[first - 1])) first -= 1;
  return first;
};

const withItems = (lines, { start, end }, wanted) => {
  const kept = lines.slice(start + 1, end);
  const itemOn = (line) => (ITEM.test(line) ? load(line)[0] : undefined);
  const known = kept.map(itemOn).filter((item) => item !== undefined);
  const indent = " ".repeat(indentOf(kept.find((line) => ITEM.test(line))));
  for (let at = kept.length - 1; at >= 0; at -= 1) {
    const item = itemOn(kept[at]);
    if (item === undefined || wanted.includes(item)) continue;
    const first = commentsAbove(kept, at, -1);
    kept.splice(first, at - first + 1);
  }
  const added = wanted.filter((item) => !known.includes(item)).map((item) => `${indent}- ${flow(item)}`);
  return [...lines.slice(0, start + 1), ...kept, ...added, ...lines.slice(end)];
};

const isListWithLines = (lines, { start, end, isInline }, value) => !isInline && isPlainList(value) && value.length > 0 && lines.slice(start + 1, end).some((line) => ITEM.test(line));

const withEntry = (lines, place, [key, ...rest], raw, value) => {
  const entry = entryOf(lines, place, key);
  const inner = raw?.[key];
  if (!entry) {
    const added = rest.length > 0 ? withValueAt(undefined, rest, value) : value;
    return value === undefined ? lines : [...lines.slice(0, place.end), lineFor(place.indent, key, added), ...lines.slice(place.end)];
  }
  if (rest.length > 0 && !entry.isInline) return withEntry(lines, entry, rest, inner, value);
  const after = rest.length > 0 ? withValueAt(inner, rest, value) : value;
  if (after === undefined) return [...lines.slice(0, entry.start), ...lines.slice(entry.end)];
  if (isListWithLines(lines, entry, after)) return withItems(lines, entry, after);
  return [...lines.slice(0, entry.start), lineFor(place.indent, key, after, entry.isInline ? remarkOf(lines[entry.start]) : ""), ...lines.slice(entry.end)];
};

const read = (text) => {
  try {
    return load(text);
  } catch {
    return undefined;
  }
};

const sameSet = (one, other) => isPlainList(one) && isPlainList(other) && one.length === other.length && one.every((item) => other.includes(item));

export const withPath = (text, keys, value) => {
  const raw = load(text);
  const lines = text.split("\n");
  const changed = withEntry(lines, { start: -1, end: lines.length, indent: 0 }, keys, raw, value).join("\n");
  const found = read(changed);
  const isRight = isDeepStrictEqual(found, withValueAt(raw, keys, sameSet(valueAt(found, keys), value) ? valueAt(found, keys) : value));
  if (!isRight) throw new Error(`Write ${keys.join(".")} into factory.yml yourself: its lines have another shape.`);
  return changed;
};
