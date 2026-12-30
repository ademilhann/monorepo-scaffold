import { load } from "../vendor/js-yaml.mjs";

const FRONT_MATTER = /^---\n([\s\S]*?)\n---\n+/;

export const readFrontMatter = (text, file = "document") => {
  const match = text.match(FRONT_MATTER);
  if (!match) throw new Error(`${file} has no front matter`);
  return { fields: load(match[1]) ?? {}, body: text.slice(match[0].length) };
};

const scalar = (value) => (typeof value === "string" || typeof value === "object" ? JSON.stringify(value) : value);

const line = ([key, value]) => `${key}: ${scalar(value)}`;

export const withFrontMatter = (fields, body) =>
  `---\n${Object.entries(fields)
    .filter(([, value]) => value !== undefined && value !== "")
    .map(line)
    .join("\n")}\n---\n\n${body}`;
