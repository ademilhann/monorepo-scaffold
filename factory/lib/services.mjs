import { bearer, requestJson } from "./http.mjs";
import { hostChecks } from "./host-setups.mjs";
import { SETUPS } from "./target-setups.mjs";

const DIGITALOCEAN = "https://api.digitalocean.com/v2";

const REFUSED = new Set([401, 403]);

const problemWith = async (attempt) => {
  try {
    await attempt();
    return { problem: "", isChecked: true };
  } catch (error) {
    return error.isRefused || REFUSED.has(error.status)
      ? { problem: "This token was refused. Look at its rights and copy it again.", isChecked: true }
      : { problem: "", isChecked: false };
  }
};

const TOKEN_CHECKS = {
  OPENAI_API_KEY: (token) => requestJson("https://api.openai.com/v1/models", { headers: bearer(token) }),
  DIGITALOCEAN_ACCESS_TOKEN: (token) => requestJson(`${DIGITALOCEAN}/account`, { headers: bearer(token) }),
};

const checksOf = () => Object.assign({}, TOKEN_CHECKS, hostChecks(), ...Object.values(SETUPS).map(({ tokenChecks }) => tokenChecks));

export const checkToken = (name, token, about) =>
  checksOf()[name] ? problemWith(() => checksOf()[name](token, about)) : Promise.resolve({ problem: "", isChecked: false });
