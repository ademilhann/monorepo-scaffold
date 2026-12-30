import { previewOf, readFactory, saveFactory } from "./factory-changes.mjs";
import { KINDS, problemOf } from "./settings.mjs";

const LEAVE = "leave";
const BACK = "back";
const MORE = "more";
const NO_LINE = "";

const spoken = ({ kind, options = [] }, value) => {
  const labelOf = (one) => options.find((option) => option.value === one)?.label ?? String(one);
  if (kind === KINDS.SWITCH) return value ? "on" : "off";
  if (Array.isArray(value)) return value.map(labelOf).join(", ") || "none";
  return labelOf(value) || "empty";
};

const EMPTY = "-";
const typedFrom = (text) => (text === EMPTY ? "" : text);
const mayBeEmpty = (field) => field.value !== "" && field.value.length !== 0 && problemOf(field, field.kind === KINDS.LIST ? [] : "") === "";
const sentence = (label, text) => text && `${label}: ${text}.`;
const factsOf = ({ help, possible, usually, path }) => [help, sentence("Possible", possible), sentence("Usually", usually), sentence("In factory.yml", path)];
const helpOf = (field, more = "") => [...factsOf(field), more, mayBeEmpty(field) && `${EMPTY} empties it.`].filter(Boolean).join(" ");

const askTyped = async (prompt, field, { shown = field.value, read = (text) => text, more } = {}) => {
  const label = field.unit ? `${field.label} (${field.unit})` : field.label;
  const answer = await prompt.ask(label, { fallback: String(shown), help: helpOf(field, more), check: (text) => problemOf(field, read(typedFrom(text))) });
  return read(typedFrom(answer));
};

const listed = (text) => text.split(/[\s,]+/).filter(Boolean);
const numberFrom = (text) => (text === "" ? "" : Number(text));

const askLines = async (prompt, field) => {
  const kept = field.value.length === 0 ? [] : await prompt.chooseMany(field.label, field.value.map((value) => ({ value, label: value })), field.value, { help: `${helpOf(field)} Take a mark away to remove a line.` });
  const added = await prompt.ask("One more line", { fallback: NO_LINE, help: "Leave it empty to add nothing." });
  return added && !kept.includes(added) ? [...kept, added] : kept;
};

const ASK = {
  [KINDS.TEXT]: askTyped,
  [KINDS.NUMBER]: (prompt, field) => askTyped(prompt, field, { read: numberFrom }),
  [KINDS.SWITCH]: (prompt, field) => prompt.confirm(field.label, field.value, { help: helpOf(field) }),
  [KINDS.CHOICE]: (prompt, field) => prompt.chooseOne(field.label, field.options, field.value, { help: helpOf(field) }),
  [KINDS.CHOICES]: (prompt, field) => prompt.chooseMany(field.label, field.options, field.value, { help: helpOf(field) }),
  [KINDS.LIST]: (prompt, field) => askTyped(prompt, field, { shown: field.value.join(", "), read: listed, more: "Separated by commas." }),
  [KINDS.LINES]: askLines,
};

const offerSave = async (root, prompt, version, changes) => {
  const { problems, lines, files } = await previewOf(root, { version, changes });
  if (problems.length > 0) return prompt.tell(`${prompt.paint.red("This does not work:")}\n${problems.map((line) => `- ${line}`).join("\n")}`);
  if (lines.length === 0) return prompt.tell("Nothing changed.");
  prompt.say(`\n${lines.map(({ sign, text }) => `  ${prompt.paint[sign === "+" ? "green" : "red"](`${sign} ${text}`)}`).join("\n")}\n`);
  if (!(await prompt.confirm("Save it?", true, { help: `Writes factory.yml and ${files.length} generated files. Nothing leaves this machine.` }))) return undefined;
  await saveFactory(root, { version, changes });
  return prompt.done("Saved. make plan shows what else follows from it.");
};

const changeField = async (root, prompt, version, field) => {
  if (field.kind === KINDS.FIXED) return prompt.tell([field.value || "Nothing yet.", ...factsOf(field), field.where].filter(Boolean).join("\n"));
  return offerSave(root, prompt, version, { [field.id]: await ASK[field.kind](prompt, field) });
};

const changeGroup = async (root, prompt, id) => {
  let isAll = false;
  for (;;) {
    const { groups, version } = readFactory(root);
    const group = groups.find((candidate) => candidate.id === id);
    const hidden = isAll ? [] : group.fields.filter(({ isExtra }) => isExtra);
    const options = [
      ...group.fields.filter((field) => !hidden.includes(field)).map((field) => ({ value: field.id, label: `${field.label}: ${spoken(field, field.value)}` })),
      ...(hidden.length > 0 ? [{ value: MORE, label: `More settings (${hidden.length})` }] : []),
      { value: BACK, label: "Back" },
    ];
    const chosen = await prompt.chooseOne(group.title, options, options[0].value, { help: group.help });
    if (chosen === BACK) return;
    if (chosen === MORE) isAll = true;
    else await changeField(root, prompt, version, group.fields.find((candidate) => candidate.id === chosen));
  }
};

export const changeSettings = async (root, prompt) => {
  for (;;) {
    const { groups, problems } = readFactory(root);
    if (problems.length > 0) throw new Error(`factory.yml is not valid. Repair it first:\n${problems.map((line) => `  - ${line}`).join("\n")}`);
    const options = [...groups.map(({ id, title }) => ({ value: id, label: title })), { value: LEAVE, label: "Leave" }];
    const chosen = await prompt.chooseOne("What do you want to change?", options, options[0].value);
    if (chosen === LEAVE) return;
    await changeGroup(root, prompt, chosen);
  }
};
