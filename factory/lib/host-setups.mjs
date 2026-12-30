import { hostOf, HOSTS, partsOf } from "./plugins.mjs";

const HOST_SETUPS = await partsOf(HOSTS, "setup.mjs");

export const hostSetupOf = (config) => ({ ...HOST_SETUPS[config.repository.host], NAME: hostOf(config).called });

export const hostChecks = () => Object.assign({}, ...Object.values(HOST_SETUPS).map(({ tokenChecks }) => tokenChecks));
