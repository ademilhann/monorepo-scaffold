import { load } from "../vendor/js-yaml.mjs";
import { flow } from "./flow.mjs";
import { withPath } from "./yaml-edit.mjs";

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

export const withValues = (text, section, values) =>
  Object.entries(values).reduce((known, [key, value]) => withPath(known, [section, key], value), text);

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

const withUnit = (project, app, values) =>
  app ? { ...project, apps: project.apps.map((known) => (known.key === app ? { ...known, ...values } : known)) } : { ...project, ...values };

export const withUnitValues = (text, { project, app }, values) => {
  const lines = text.split("\n");
  const section = sectionBounds(lines, "projects");
  const isInOneLine = (line) => /^ {2}- \{.*\}\s*$/.test(line);
  const isProject = (line) => (/^ {2}- name: /.test(line) || isInOneLine(line)) && load(line)[0].name === project;
  const start = lines.findIndex((line, index) => index > section.start && index < section.end && isProject(line));
  if (start < 0) throw new Error(`Write ${JSON.stringify(values)} into the project "${project}" of factory.yml yourself: its lines have another shape.`);
  const next = lines.findIndex((line, index) => index > start && index < section.end && /^ {2}- /.test(line));
  const end = next < 0 ? section.end : next;
  if (isInOneLine(lines[start])) lines[start] = `  - ${flow(withUnit(load(lines[start])[0], app, values))}`;
  else if (app) withAppValues(lines, start, end, app, values);
  else for (const [key, value] of Object.entries(values)) withKey(lines, start, end, key, value);
  return lines.join("\n");
};
