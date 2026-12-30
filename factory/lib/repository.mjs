const REMOTE = /^(?:\w+:\/\/)?(?:[^@/]+@)?([^:/]+)(?::\d+)?[:/](.+?)\/([^/]+?)(?:\.git)?\/?$/;
const SCAFFOLD = "sf-scaffold";
const NOWHERE = { host: "", address: "", owner: "", name: "" };

const HOST_NAMES = [
  { host: "github", matches: (server) => server === "github.com" },
  { host: "gitlab", matches: (server) => server.includes("gitlab") },
];

export const nameOf = ({ repository }) => `${repository.owner}/${repository.name}`;

export const partsOfRemote = (remote) => {
  const [, server = "", owner = "", name = ""] = REMOTE.exec(remote) ?? [];
  return { server, owner, name };
};

export const isScaffold = (remote) => partsOfRemote(remote).name === SCAFFOLD;

export const leadsTo = (remote, { repository }) => {
  const { server, owner, name } = partsOfRemote(remote);
  return server === new URL(repository.address).hostname && owner === repository.owner && name === repository.name;
};

export const repositoryFrom = (remote) => {
  const { server, owner, name } = partsOfRemote(remote);
  const known = HOST_NAMES.find(({ matches }) => matches(server));
  return known && name !== SCAFFOLD ? { host: known.host, address: `https://${server}`, owner, name } : NOWHERE;
};
