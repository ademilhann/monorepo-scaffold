const HEADER = /^([a-z]*)(?:\(([^)]*)\))?(!)?: (.*)$/;
const GENERATED = /^(Merge |Revert "|fixup! |squash! )/;

export const scopesOf = (config) => [
  ...new Set([
    ...config.projects.map((project) => project.name),
    ...config.units.map((unit) => unit.name),
    ...config.ci.commits.extra_scopes,
  ]),
];

export const problemsOfMessage = (message, config) => {
  const lines = message.split("\n").filter((line) => !line.startsWith("#"));
  const header = (lines[0] ?? "").trimEnd();
  if (GENERATED.test(header)) return [];
  const { types, max_subject_length: limit } = config.ci.commits;
  const match = header.match(HEADER);
  if (!match) return ["the first line must look like <type>(<scope>): <description>"];
  const [, type, scope, , subject] = match;
  const scopes = scopesOf(config);
  return [
    !types.includes(type) && `the type "${type}" is not one of ${types.join(", ")}`,
    scope !== undefined && !scopes.includes(scope) && `the scope "${scope}" is not one of ${scopes.join(", ")}`,
    subject.trim() === "" && "the description is empty",
    /^[A-Z][a-z]/.test(subject) && "the description starts with a lower case letter",
    subject.endsWith(".") && "the description does not end with a full stop",
    header.length > limit && `the first line has ${header.length} characters, the limit is ${limit}`,
    lines.length > 1 && lines[1].trim() !== "" && "an empty line has to follow the first line",
  ].filter(Boolean);
};
