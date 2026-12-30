import { requestJson } from "../../../lib/http.mjs";
import { nameOf } from "../../../lib/repository.mjs";

const PAGE = 100;
const MISSING = 404;

export const gitlabWith = ({ repository }, token) => {
  const root = `${repository.address}/api/v4`;
  const project = `/projects/${encodeURIComponent(nameOf({ repository }))}`;
  const send = (method, place, body) => requestJson(`${root}${place}`, { method, body, headers: { "PRIVATE-TOKEN": token } });
  const orNothing = (error) => {
    if (error.status === MISSING) return undefined;
    throw error;
  };
  const list = async (place, page = 1) => {
    const found = await send("GET", `${project}${place}?per_page=${PAGE}&page=${page}`);
    return found.length < PAGE ? found : [...found, ...(await list(place, page + 1))];
  };
  return {
    send,
    root,
    list,
    find: (place) => send("GET", place).catch(orNothing),
    findProject: () => send("GET", project).catch(orNothing),
    inProject: (method, place, body) => send(method, `${project}${place}`, body),
  };
};
