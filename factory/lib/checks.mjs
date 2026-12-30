import { NAME } from "./config.mjs";

export const matching = (pattern, hint) => (text) => (pattern.test(text) ? "" : hint);
export const checkName = matching(NAME, "Lower case letters, digits and dashes, starting with a letter.");
export const checkFilled = (text) => (text ? "" : "This one is needed.");
export const checkUrl = (text) => (text === "" || /^https?:\/\/\S+$/.test(text) ? "" : "An address starting with https://, or nothing.");
export const checkFilledUrl = (text) => checkFilled(text) || checkUrl(text);
