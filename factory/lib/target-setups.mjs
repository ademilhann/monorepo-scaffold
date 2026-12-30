import { partsOf, TARGETS } from "./plugins.mjs";

export const SETUPS = await partsOf(TARGETS, "setup.mjs");
