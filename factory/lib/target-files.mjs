import { partsOf, TARGETS } from "./plugins.mjs";

const MAKERS = await partsOf(TARGETS, "files.mjs");

export const targetFiles = (config) => Object.assign({}, ...Object.values(MAKERS).map(({ files }) => files(config)));
