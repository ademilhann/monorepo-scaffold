import { bearer, requestJson } from "../../../lib/http.mjs";

const PORT = "8080";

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
