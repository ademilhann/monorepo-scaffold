import { checkFilledUrl } from "../../../lib/checks.mjs";
import { requireService, saveUnit, serviceSteps, tokenOf } from "../../../lib/steps/services.mjs";
import { coolify } from "./api.mjs";

const TOKEN = "COOLIFY_TOKEN";
const PORT = "8080";

const addressOf = ({ targets }) => Object.values(targets).find((target) => target.provider === "coolify")?.url ?? "";

export const PREPARED_BY = "services-coolify";
export const tokenChecks = { [TOKEN]: (token, config) => coolify(addressOf(config), token).projects() };

export const ask = async (prompt) => ({
  provider: "coolify",
  url: await prompt.ask("Address of your Coolify", {
    check: checkFilledUrl,
    help: "The page you open to manage Coolify, like https://coolify.example.com. GitHub has to be able to reach it.",
  }),
});

const chooseThing = (prompt, question, things, help) => {
  if (things.length === 0) throw new Error(`Coolify has nothing to choose for "${question}". Create one there and come back.`);
  if (things.length === 1) return things[0].uuid;
  return prompt.chooseOne(question, things.map(({ uuid, name }) => ({ value: uuid, label: name })), things[0].uuid, { help });
};

const setUp = async ({ facts, prompt, root }, units, token) => {
  const api = coolify(addressOf(facts.config), token);
  const [known, projects, servers] = await Promise.all([api.applications(), api.projects(), api.servers()]);
  const project = await chooseThing(prompt, "Coolify project", projects, "The applications are created in its production environment.");
  const server = await chooseThing(prompt, "Coolify server", servers, "The machine the containers run on.");
  for (const unit of units) {
    const id = known.find(({ name }) => name === unit.name)?.uuid ?? (await api.createApplication({ project, server, name: unit.name, image: unit.image, url: unit.url }));
    await api.setValues(id, { PORT });
    await saveUnit(root, unit, { service_id: id });
    prompt.answered(unit.name, id);
  }
  prompt.tell("\nA private image needs its login on the server: docker login there once. Public ones need nothing.");
};

export const steps = (facts) => serviceSteps({ provider: "coolify", label: "Coolify", token: TOKEN, setUp }, facts);

export const sendValues = async (session, unit, values) => {
  requireService(unit);
  return coolify(addressOf(session.facts.config), await tokenOf(session, TOKEN)).setValues(unit.service_id, values);
};
