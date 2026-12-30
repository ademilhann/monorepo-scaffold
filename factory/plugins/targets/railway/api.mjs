import { refusal, requestJson } from "../../../lib/http.mjs";

const RAILWAY = "https://backboard.railway.com/graphql/v2";
const PORT = "8080";

const nodesOf = (connection) => connection.edges.map((edge) => edge.node);

export const railway = (token, api = process.env.RAILWAY_API || RAILWAY) => {
  const ask = async (query, variables = {}) => {
    const { data, errors } = await requestJson(api, { method: "POST", headers: { "Project-Access-Token": token }, body: { query, variables } });
    if (errors?.length > 0) throw refusal(`Railway: ${errors[0].message}`);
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
