import { checkFilled } from "../../../lib/checks.mjs";
import { requireService, saveUnit, serviceSteps, tokenOf } from "../../../lib/steps/services.mjs";
import { railway } from "./api.mjs";

const TOKEN = "RAILWAY_TOKEN";
const PORT = "8080";

export const PREPARED_BY = "services-railway";
export const tokenChecks = { [TOKEN]: (token) => railway(token).place() };

const environmentOf = async (prompt, vault) => {
  const token =
    vault.value(TOKEN) ||
    (await prompt.secret("Railway project token", {
      help: "In your Railway project: Settings, Tokens, choose the production environment, Create. The release uses it to deploy. It stays on this machine and goes to GitHub as a secret. Empty: type the environment id instead.",
    }));
  if (!token) return "";
  try {
    const { environmentId } = await railway(token).place();
    vault.keep(TOKEN, token);
    return environmentId;
  } catch (error) {
    prompt.tell(`  ${error.message}. Type the environment id instead.`);
    return "";
  }
};

export const ask = async (prompt, machine, product, vault) => ({
  provider: "railway",
  environment_id:
    (await environmentOf(prompt, vault)) ||
    (await prompt.ask("Railway environment id", {
      check: checkFilled,
      help: "Open the project on Railway: the address ends with environmentId= and this id.",
    })),
});

const setUp = async ({ prompt, root }, units, token) => {
  const api = railway(token);
  const place = await api.place();
  const known = await api.services(place);
  for (const unit of units) {
    const id = known.find(({ name }) => name === unit.name)?.id ?? (await api.createService(place, unit.name));
    await api.setValues(place, id, { PORT });
    const url = unit.url || ((await prompt.confirm(`Give ${unit.name} a free address of Railway?`)) ? await api.createAddress(place, id) : "");
    await saveUnit(root, unit, { service_id: id, ...(url && { url }) });
    prompt.answered(unit.name, url || id);
  }
  prompt.tell("\nPrivate images need their login in the settings of each service, under Source. Public ones need nothing.");
};

export const steps = (facts) => serviceSteps({ provider: "railway", label: "Railway", token: TOKEN, setUp }, facts);

export const sendValues = async (session, unit, values) => {
  requireService(unit);
  const api = railway(await tokenOf(session, TOKEN));
  return api.setValues(await api.place(), unit.service_id, values);
};
