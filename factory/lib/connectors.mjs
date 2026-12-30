export const SESSION = "session";
export const READ = "read";
export const WRITE = "write";
const REVIEWER = "reviewer";
const ACCESS = [READ, WRITE];
const ADDRESS = /^https:\/\/[^\s@]+$/;
const VARIABLE = /^[A-Z][A-Z0-9_]*$/;
const RESERVED_ENDING = /_write$/;

const isMap = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isToolList = (value) => value === undefined || (Array.isArray(value) && value.length > 0 && value.every((tool) => typeof tool === "string"));

const addressProblems = (where, url) => (ADDRESS.test(url ?? "") ? [] : [`${where} must be an https address without a user name or a password`]);

const partProblems = (access, part) => {
  if (!isMap(part)) return [`${access} must hold url or tools`];
  return [...(part.url === undefined ? [] : addressProblems(`${access}.url`, part.url)), ...(isToolList(part.tools) ? [] : [`${access}.tools must be a list of tool names`])];
};

export const connectorProblems = ({ name, url, token, read, write, client_id: ids }) => [
  ...addressProblems("url", url),
  ...partProblems(READ, read),
  ...(isMap(read) && !read.url && !read.tools ? ["read needs an address of its own or the tools that only read, so that nobody writes by accident"] : []),
  ...(write === undefined ? [] : partProblems(WRITE, write)),
  ...(isMap(write) && write.tools && !(isMap(read) && read.tools) ? ["write.tools needs read.tools next to it: whoever writes also reads"] : []),
  ...(token === undefined || VARIABLE.test(token) ? [] : ["token must be the name of an environment variable, never the token itself"]),
  ...(ids === undefined || isMap(ids) ? [] : ["client_id must name an id for each tool"]),
  ...(RESERVED_ENDING.test(name ?? "") ? ["name must not end in _write"] : []),
];

export const serverKey = ({ name }, access) => `${name.replaceAll("_", "-")}${access === WRITE ? "-write" : ""}`;

const toolsOf = ({ read, write }, access) => {
  if (access === READ) return read.tools ?? [];
  return write.tools ? [...(read.tools ?? []), ...write.tools] : [];
};

const serverOf = (connector, access) => ({
  key: serverKey(connector, access),
  title: connector.title,
  access,
  url: connector[access].url ?? connector.url,
  tools: toolsOf(connector, access),
  token: connector.token ?? "",
  client_id: connector.client_id,
  callback_port: connector.callback_port,
});

const accessOf = (grants, who) => grants[who] ?? (who.endsWith(`-${REVIEWER}`) ? grants[REVIEWER] : undefined);

export const worksWith = ({ client_id: ids }, tool) => !ids || Boolean(ids[tool]);

export const serversFor = ({ agents, connectors }, who, tool) =>
  Object.entries(agents.connectors)
    .map(([name, grants]) => [connectors.find((connector) => connector.name === name), accessOf(grants, who)])
    .filter(([connector, access]) => access && worksWith(connector, tool))
    .map(([connector, access]) => {
      const { client_id: ids, ...server } = serverOf(connector, access);
      return { ...server, client_id: ids?.[tool] ?? "" };
    });

export const allowedTools = (granted, connectors) =>
  Object.fromEntries(
    Object.entries(granted).flatMap(([name, grants]) => {
      const connector = connectors.find((candidate) => candidate.name === name);
      return [...new Set(Object.values(grants))].map((access) => [serverKey(connector, access), toolsOf(connector, access)]);
    }),
  );

const whoProblem = (where, who, { roles, jobs }) => {
  if ([SESSION, ...roles].includes(who)) return [];
  if (jobs.includes(who)) return [`${where}.${who}: agents in CI reach no connector, because strangers can write what they read`];
  return [`${where}: "${who}" is not one of ${[SESSION, ...roles].join(", ")}`];
};

const grantProblems = (where, connector, [who, access], known) => {
  const problem = whoProblem(where, who, known);
  if (problem.length > 0) return problem;
  if (!ACCESS.includes(access)) return [`${where}.${who} must be ${ACCESS.join(" or ")}`];
  return access === WRITE && !connector.write ? [`${where}.${who}: ${connector.title} only reads`] : [];
};

export const grantsProblems = (granted, { connectors, tools, sharing, ...known }) => {
  if (!isMap(granted)) return ["agents.connectors must hold a connector and its agents, like { jira: { analyst: read } }"];
  return Object.entries(granted).flatMap(([name, grants]) => {
    const where = `agents.connectors.${name}`;
    const connector = connectors.find((candidate) => candidate.name === name);
    if (!connector) return [`agents.connectors: there is no connector "${name}"; there are ${connectors.map((candidate) => candidate.name).join(", ")}`];
    if (!isMap(grants)) return [`${where} must say who may do what, like { ${SESSION}: ${READ} }`];
    const unreachable = tools.length > 0 && !tools.some((tool) => worksWith(connector, tool));
    return [
      ...(unreachable ? [`${where}: ${connector.title} works with ${Object.keys(connector.client_id).join(", ")}, and none of them is in agents.tools`] : []),
      ...(tools.length > 0 && !grants[SESSION] && tools.every((tool) => sharing.includes(tool)) ? [`${where}: ${tools.join(" and ")} give every agent the services of the session, so grant it to ${SESSION}`] : []),
      ...Object.entries(grants).flatMap((grant) => grantProblems(where, connector, grant, known)),
    ];
  });
};

export const usualGrants = ({ usual = [SESSION] }) => Object.fromEntries(usual.map((who) => [who, READ]));

export const describeGrants = (granted) =>
  Object.entries(granted)
    .map(([name, grants]) => `${name} (${Object.entries(grants).map(([who, access]) => `${who}: ${access}`).join(", ")})`)
    .join("; ");
