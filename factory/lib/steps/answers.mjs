import { summaryOf } from "../summary.mjs";
import { expandConfig, readStacks } from "../config.mjs";
import { readMachine } from "../machine.mjs";
import { remembering } from "../prompt.mjs";
import { applyAnswers, changeFactoryFile, refuseProblems } from "../setup.mjs";
import { withTarget, withUnitValues, withValues } from "../factory-file.mjs";
import { askAgents, askPlace, askProduct, askProject, askProjects, askRepository, askTargets, chooseStacks } from "../wizard.mjs";
import { done, doneWhen, listOf, missing } from "./state.mjs";

const GROUP = "Your product";
const SECTIONS = ["product", "repository", "agents", "places", "projects"];

const NOTES = {
  product: ({ title, name, package: base }) => `${title} · ${name} · ${base}`,
  repository: ({ owner, name }) => `${owner}/${name}`,
  agents: ({ tools, ci_runner: runner }) => `${tools.join(", ") || "none"} · on GitHub: ${runner}`,
  places: ({ targets }) => Object.keys(targets).join(", ") || "nowhere yet",
  projects: (projects) => listOf(projects.map((project) => project.name)) || "none",
};

const answersIn = ({ isCreated, draft, raw }) =>
  isCreated
    ? { product: raw.product, repository: raw.repository, agents: raw.agents, places: { targets: raw.targets ?? {}, registry: raw.registry }, projects: raw.projects }
    : draft;

const staleAfter = {
  product: (before, after) => before?.name !== after.name && ["projects"],
  places: (before, after) => Object.keys(before?.targets ?? {}).some((name) => !after.targets[name]) && ["projects"],
};

const askFirst = (id, askIt) => async ({ prompt, facts, memory, root }) => {
  const machine = { ...readMachine(root), product: facts.draft.product?.name };
  const asking = remembering(prompt, {
    known: memory.read().answers[id] ?? {},
    save: (key, value) => memory.answer(id, key, value),
    replay: !facts.draft[id],
  });
  const answer = await askIt(asking, machine, facts.draft, memory);
  const stale = staleAfter[id]?.(facts.draft[id], answer);
  if (stale) memory.forget(...stale);
  memory.decide({ [id]: answer });
};

const ASK = {
  product: (prompt, machine) => askProduct(prompt, machine),
  repository: (prompt, machine) => askRepository(prompt, machine),
  agents: (prompt, machine) => askAgents(prompt, machine),
  places: (prompt, machine, draft, memory) => askTargets(prompt, machine, draft.product, memory),
  projects: (prompt, machine, draft) => askProjects(prompt, { product: draft.product, targets: draft.places.targets }),
};

export const addProjects = async ({ prompt, facts, root }) => {
  const known = { product: facts.raw.product, targets: facts.raw.targets ?? {}, projects: [...facts.raw.projects] };
  const added = [];
  for (const stack of await chooseStacks(prompt)) {
    const project = await askProject(prompt, known, stack);
    known.projects.push(project);
    added.push(project);
  }
  if (added.length === 0) return prompt.tell("Nothing was changed.");
  refuseProblems(root, { ...facts.raw, projects: known.projects });
  return prompt.tell(`\nCreated ${applyAnswers(root, { projects: added }).created.join(", ")}.`);
};

const addPlaces = async ({ prompt, facts, memory, root }) => {
  const { targets, registry } = await askTargets(prompt, readMachine(root), facts.raw.product, memory);
  const known = facts.raw.targets ?? {};
  const added = Object.entries(targets).filter(([name]) => !known[name]);
  if (added.length === 0) return prompt.tell("These places are in factory.yml already. Change their details there, then run make factory-sync.");
  const everywhere = { ...known, ...Object.fromEntries(added) };
  const moves = [];
  for (const unit of facts.config.units.filter((candidate) => candidate.role !== "mobile" && !known[candidate.target])) {
    moves.push([unit, await askPlace(prompt, everywhere, unit.name)]);
  }
  changeFactoryFile(root, (text) => {
    const placed = added.reduce((current, [name, target]) => withTarget(current, name, target), withValues(text, "registry", registry));
    return moves.reduce((current, [unit, values]) => withUnitValues(current, unit, values), placed);
  });
  return prompt.tell("factory.yml and the workflows know the new places.");
};

const CHANGE = {
  product: async ({ prompt }) =>
    prompt.tell("The names are part of every project now. The description and the title can be changed in factory.yml; make factory-sync spreads them."),
  repository: async ({ prompt, facts, root }) => {
    const repository = await askRepository(prompt, { ...readMachine(root), repository: facts.raw.repository });
    changeFactoryFile(root, (text) => withValues(text, "repository", repository));
  },
  agents: async ({ prompt, facts, root }) => {
    const agents = await askAgents(prompt, { agentTools: facts.raw.agents.tools });
    changeFactoryFile(root, (text) => withValues(text, "agents", agents));
  },
  places: addPlaces,
  projects: addProjects,
};

const TITLES = {
  product: "Name and package",
  repository: "Repository and approvers",
  agents: "Coding agents",
  places: "Where it runs",
  projects: "Projects",
};

const NEEDS = { places: ["product"], projects: ["product", "places"] };

const create = async ({ prompt, facts, root }) => {
  const { places, ...draft } = facts.draft;
  const answers = { ...draft, ...places };
  const raw = { ...facts.raw, ...answers };
  refuseProblems(root, raw);
  prompt.say(`\n${summaryOf(expandConfig(raw, readStacks(root))).map((line) => `  ${line}`).join("\n")}\n`);
  if (!(await prompt.confirm("Create it?", true, { help: "Writes factory.yml, the projects, the workflows and the agent files into this folder. Nothing leaves this machine." }))) return;
  const { created } = applyAnswers(root, answers);
  prompt.tell(`\nCreated ${created.join(", ") || "no project"}.`);
};

export const answerSteps = (facts) => {
  const answers = answersIn(facts);
  const asked = SECTIONS.map((id) => ({
    id,
    group: GROUP,
    title: TITLES[id],
    needs: facts.isCreated ? [] : (NEEDS[id] ?? []),
    status: () => (answers[id] ? done(NOTES[id](answers[id])) : missing("not answered yet")),
    run: facts.isCreated ? CHANGE[id] : askFirst(id, ASK[id]),
  }));
  return [
    ...asked,
    {
      id: "create",
      group: GROUP,
      title: "Create the files",
      needs: SECTIONS,
      status: () => doneWhen(facts.isCreated, "factory.yml, projects, workflows and agent files", "after the answers above"),
      run: facts.isCreated ? async ({ prompt }) => prompt.tell("The files are there. make factory-sync writes the generated ones again.") : create,
    },
  ];
};
