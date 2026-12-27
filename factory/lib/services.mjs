const RAILWAY = "https://backboard.railway.com/graphql/v2";
const DIGITALOCEAN = "https://api.digitalocean.com/v2";
const GITHUB = "https://api.github.com";
const TIMEOUT = 20_000;
const PORT = "8080";

const requestJson = async (url, { method = "GET", headers = {}, body } = {}) => {
  const response = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json", Accept: "application/json", ...headers },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT),
  });
  const text = await response.text();
  if (!response.ok) throw Object.assign(new Error(`${new URL(url).host} answered ${response.status}`), { status: response.status });
  return text ? JSON.parse(text) : {};
};

const bearer = (token) => ({ Authorization: `Bearer ${token}` });
const nodesOf = (connection) => connection.edges.map((edge) => edge.node);

export const railway = (token, api = process.env.RAILWAY_API || RAILWAY) => {
  const ask = async (query, variables = {}) => {
    const { data, errors } = await requestJson(api, { method: "POST", headers: { "Project-Access-Token": token }, body: { query, variables } });
    if (errors?.length > 0) throw new Error(`Railway: ${errors[0].message}`);
    return data;
  };
  return {
    place: async () => (await ask("query { projectToken { projectId environmentId } }")).projectToken,
    services: async ({ projectId }) =>
      nodesOf((await ask("query($id: String!) { project(id: $id) { services { edges { node { id name } } } } }", { id: projectId })).project.services),
    createService: async ({ projectId, environmentId }, name) => {
      const input = { projectId, environmentId, name };
      return (await ask("mutation($input: ServiceCreateInput!) { serviceCreate(input: $input) { id } }", { input })).serviceCreate.id;
    },
    setValues: ({ projectId, environmentId }, serviceId, variables) =>
      ask("mutation($input: VariableCollectionUpsertInput!) { variableCollectionUpsert(input: $input) }", {
        input: { projectId, environmentId, serviceId, variables, skipDeploys: true },
      }),
    createAddress: async ({ environmentId }, serviceId) => {
      const input = { environmentId, serviceId, targetPort: Number(PORT) };
      const { serviceDomainCreate } = await ask("mutation($input: ServiceDomainCreateInput!) { serviceDomainCreate(input: $input) { domain } }", { input });
      return `https://${serviceDomainCreate.domain}`;
    },
  };
};

export const coolify = (address, token) => {
  const call = (method, place, body) => requestJson(`${address.replace(/\/$/, "")}/api/v1${place}`, { method, headers: bearer(token), body });
  return {
    projects: () => call("GET", "/projects"),
    servers: () => call("GET", "/servers"),
    applications: () => call("GET", "/applications"),
    createApplication: async ({ project, server, name, image, url }) => {
      const { uuid } = await call("POST", "/applications/dockerimage", {
        project_uuid: project,
        server_uuid: server,
        environment_name: "production",
        docker_registry_image_name: image,
        name,
        ports_exposes: PORT,
        instant_deploy: false,
        ...(url && { domains: url }),
      });
      return uuid;
    },
    setValues: (id, values) =>
      call("PATCH", `/applications/${id}/envs/bulk`, { data: Object.entries(values).map(([key, value]) => ({ key, value })) }),
  };
};

const REFUSED = new Set([401, 403]);

const problemWith = async (attempt) => {
  try {
    await attempt();
    return { problem: "", isChecked: true };
  } catch (error) {
    return REFUSED.has(error.status) || /^Railway:/.test(error.message)
      ? { problem: "This token was refused. Look at its rights and copy it again.", isChecked: true }
      : { problem: "", isChecked: false };
  }
};

const repositoryToken = async (token, { repository }) => {
  const { permissions } = await requestJson(`${GITHUB}/repos/${repository}`, { headers: bearer(token) });
  if (!permissions?.push) throw Object.assign(new Error("no right to push"), { status: 403 });
};

const TOKEN_CHECKS = {
  REPO_PAT: repositoryToken,
  OPENAI_API_KEY: (token) => requestJson("https://api.openai.com/v1/models", { headers: bearer(token) }),
  DIGITALOCEAN_ACCESS_TOKEN: (token) => requestJson(`${DIGITALOCEAN}/account`, { headers: bearer(token) }),
  RAILWAY_TOKEN: (token) => railway(token).place(),
  COOLIFY_TOKEN: (token, { coolifyUrl }) => coolify(coolifyUrl, token).projects(),
};

export const checkToken = (name, token, about) =>
  TOKEN_CHECKS[name] ? problemWith(() => TOKEN_CHECKS[name](token, about)) : Promise.resolve({ problem: "", isChecked: false });
