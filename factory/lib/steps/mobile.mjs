import path from "node:path";
import { done, doneWhen, missing, optional } from "./state.mjs";

const GROUP = "Mobile";
const EAS = ["--yes", "eas-cli"];
const ENVIRONMENTS = ["production", "preview"];
const ADDRESS = /^https?:\/\/\S+$/;

const inProject = ({ root, run }, project) => (...args) => run("npx", [...EAS, ...args], { cwd: path.join(root, project.path) });

const link = async (session, project, { isLinked, hasUpdates }) => {
  const { prompt } = session;
  const eas = inProject(session, project);
  prompt.tell("Expo builds the app and sends updates to the phones. A free account is enough to start: https://expo.dev/signup\n");
  if (!eas("whoami") && !eas("login")) throw new Error("The sign-in to Expo did not finish.");
  if (!isLinked && !eas("init")) throw new Error("Expo did not create the project.");
  if (!hasUpdates && !eas("update:configure")) throw new Error("The updates are not set up yet.");
};

const setAddress = async (session, project, api) => {
  const { memory, prompt } = session;
  const address = await prompt.ask("Address of the API", {
    fallback: api,
    check: (text) => (ADDRESS.test(text) ? "" : "An address starting with https://."),
    help: "The installed app calls your API here. It is part of the app, so everyone can read it.",
  });
  const eas = inProject(session, project);
  for (const environment of ENVIRONMENTS) {
    if (!eas("env:set", environment, "--name", "EXPO_PUBLIC_API_URL", "--value", address, "--visibility", "plaintext", "--non-interactive")) {
      throw new Error("Expo did not take the address.");
    }
  }
  memory.confirm(`mobile-api-${project.name}`, address);
};

const buildFirst = async (session, project) => {
  const { memory, prompt } = session;
  prompt.tell("The first build asks for your Apple and Google accounts and makes the signing keys. After it, releases build alone.\n");
  prompt.tell("Apple: https://developer.apple.com/programs/enroll    Google: https://play.google.com/console/signup\n");
  if (!(await prompt.confirm("Start the first store build now?", false))) return;
  if (!inProject(session, project)("build", "--profile", "production", "--platform", "all")) throw new Error("The build did not start.");
  memory.confirm(`mobile-build-${project.name}`);
};

export const mobileSteps = (facts) => {
  if (!facts.isCreated) return [];
  const api = facts.config.units.find((unit) => unit.role === "api" && unit.url)?.url ?? "";
  return facts.config.projects
    .filter((project) => facts.mobile[project.name])
    .flatMap((project) => {
      const state = facts.mobile[project.name];
      const address = facts.confirmed[`mobile-api-${project.name}`];
      const isBuilt = facts.confirmed[`mobile-build-${project.name}`];
      return [
        { id: `mobile-link-${project.name}`, group: GROUP, title: `Expo project of ${project.name}`, needs: ["dependencies"], needsTerminal: true, status: () => doneWhen(state.isLinked && state.hasUpdates, "linked, with updates over the air", state.isLinked ? "updates over the air are off" : "not linked to Expo"), run: (session) => link(session, project, state) },
        { id: `mobile-api-${project.name}`, group: GROUP, title: "Address of the API", needs: [`mobile-link-${project.name}`], status: () => (address ? done(address) : missing("the installed app does not know it")), run: (session) => setAddress(session, project, api) },
        { id: `mobile-build-${project.name}`, group: GROUP, title: "First store build", needs: [`mobile-link-${project.name}`], needsTerminal: true, status: () => (isBuilt ? done("started") : optional("needs an Apple and a Google developer account")), run: (session) => buildFirst(session, project) },
      ];
    });
};
