import { withUnitValues } from "../factory-file.mjs";
import { changeFactoryFile } from "../setup.mjs";
import { doneWhen, listOf } from "./state.mjs";

export const GROUP = "Where it runs";

export const saveUnit = (root, unit, values) => changeFactoryFile(root, (text) => withUnitValues(text, unit, values));

export const tokenOf = ({ memory, prompt }, name) =>
  memory.value(name) || prompt.secret(name, { help: "The pipeline does not give a secret back, so this machine needs it once more. It is kept in deploy.env, which git ignores." });

const withoutQuestions = (prompt) => ({
  ...prompt,
  confirm: async () => false,
  chooseOne: async (question) => {
    throw new Error(`${question}: there is a choice, so do this one with make init-doctor`);
  },
});

const applyFor = ({ label, setUp }, absent, value) =>
  value
    ? {
        what: `services at ${label}: ${absent.map(({ name }) => name).join(", ")}`,
        changesFiles: true,
        run: (session) => setUp({ ...session, prompt: withoutQuestions(session.prompt) }, absent, value),
      }
    : undefined;

export const serviceSteps = ({ provider, label, token, setUp }, { config, memory }) => {
  const units = config.units.filter((unit) => unit.provider === provider);
  if (units.length === 0) return [];
  const absent = units.filter((unit) => !unit.service_id);
  return [
    {
      id: `services-${provider}`,
      group: GROUP,
      title: `Services at ${label}`,
      status: () => doneWhen(absent.length === 0, listOf(units.map(({ name }) => name)), `no service for ${listOf(absent.map(({ name }) => name))}`),
      apply: applyFor({ label, setUp }, absent, memory.given(token)),
      run: async (session) => {
        const { memory, prompt } = session;
        prompt.tell(`Looks for ${listOf(units.map(({ name }) => name))} at ${label} and creates what is missing, empty until the first release.\n`);
        if (absent.length === 0 || !(await prompt.confirm("Go on?"))) return;
        const value = await tokenOf(session, token);
        if (!value) return;
        memory.keep(token, value);
        await setUp(session, absent, value);
      },
    },
  ];
};

export const requireService = (unit) => {
  if (!unit.service_id) throw new Error(`Create the service of ${unit.name} first.`);
};
