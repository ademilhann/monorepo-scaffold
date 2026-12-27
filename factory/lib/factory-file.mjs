import { load } from "../vendor/js-yaml.mjs";

const PLAIN = /^[A-Za-z][\w./-]*$/;
const RESERVED = /^(true|false|null|yes|no|on|off|y|n)$/i;

const scalar = (value) => {
  if (typeof value !== "string") return JSON.stringify(value);
  return PLAIN.test(value) && !RESERVED.test(value) ? value : JSON.stringify(value);
};

export const flow = (value) => {
  if (Array.isArray(value)) return `[${value.map(flow).join(", ")}]`;
  if (value && typeof value === "object") {
    return `{ ${Object.entries(value)
      .map(([key, inner]) => `${key}: ${flow(inner)}`)
      .join(", ")} }`;
  }
  return scalar(value);
};

const isList = (value) => Array.isArray(value) && value.some((item) => typeof item === "object");

const block = (entries, indent) =>
  entries
    .filter(([, value]) => value !== "" && value !== undefined)
    .map(([key, value]) =>
      isList(value)
        ? `${indent}${key}:\n${value.map((item) => `${indent}  - ${flow(item)}`).join("\n")}`
        : `${indent}${key}: ${flow(value)}`,
    );

const sectionBounds = (lines, section) => {
  const start = lines.findIndex((line) => line.startsWith(`${section}:`));
  if (start < 0) throw new Error(`factory.yml has no section "${section}"`);
  const next = lines.findIndex((line, index) => index > start && /^\S/.test(line));
  let end = next < 0 ? lines.length : next;
  while (end > start + 1 && lines[end - 1].trim() === "") end -= 1;
  return { start, end };
};

export const withValues = (text, section, values) => {
  const lines = text.split("\n");
  for (const [key, value] of Object.entries(values)) {
    const { start, end } = sectionBounds(lines, section);
    const line = `  ${key}: ${flow(value)}`;
    const known = lines.findIndex((current, index) => index > start && index < end && current.startsWith(`  ${key}:`));
    if (known >= 0) lines[known] = line;
    else lines.splice(end, 0, line);
  }
  return lines.join("\n");
};

const withLines = (text, section, added) => {
  const lines = text.split("\n");
  const { start, end } = sectionBounds(lines, section);
  lines.splice(end, 0, ...added.join("\n").split("\n"));
  lines[start] = `${section}:`;
  return lines.join("\n");
};

export const withTarget = (text, name, target) =>
  withLines(text, "targets", [`  ${name}:`, ...block(Object.entries(target), "    ")]);

export const withProject = (text, project) => {
  const [first, ...rest] = block(Object.entries(project), "    ");
  return withLines(text, "projects", [`  - ${first.trim()}`, ...rest]);
};

const withKey = (lines, start, end, key, value) => {
  const line = `    ${key}: ${flow(value)}`;
  const known = lines.findIndex((current, index) => index > start && index < end && current.startsWith(`    ${key}:`));
  if (known >= 0) lines[known] = line;
  else lines.splice(end, 0, line);
};

const withAppValues = (lines, start, end, app, values) => {
  const appOn = (line) => (/^\s+- \{.*\}\s*$/.test(line) ? load(line)[0] : {});
  const at = lines.findIndex((line, index) => index > start && index < end && appOn(line).key === app);
  if (at < 0) throw new Error(`Write ${JSON.stringify(values)} into the app "${app}" of factory.yml yourself: its lines have another shape.`);
  lines[at] = `${/^\s+/.exec(lines[at])[0]}- ${flow({ ...appOn(lines[at]), ...values })}`;
};

export const withUnitValues = (text, { project, app }, values) => {
  const lines = text.split("\n");
  const section = sectionBounds(lines, "projects");
  const isProject = (line) => /^ {2}- name: /.test(line) && load(line)[0].name === project;
  const start = lines.findIndex((line, index) => index > section.start && index < section.end && isProject(line));
  if (start < 0) throw new Error(`Write ${JSON.stringify(values)} into the project "${project}" of factory.yml yourself: its lines have another shape.`);
  const next = lines.findIndex((line, index) => index > start && index < section.end && /^ {2}- /.test(line));
  const end = next < 0 ? section.end : next;
  if (app) withAppValues(lines, start, end, app, values);
  else for (const [key, value] of Object.entries(values)) withKey(lines, start, end, key, value);
  return lines.join("\n");
};
