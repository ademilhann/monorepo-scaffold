import { summaryOf } from "../summary.mjs";
import { expandConfig, readStacks } from "../config.mjs";
import { readMachine } from "../machine.mjs";
import { remembering, suggesting } from "../prompt.mjs";
import { applyAnswers, changeFactoryFile, refuseProblems, whileBorrowing } from "../setup.mjs";
import { withTarget, withUnitValues, withValues } from "../factory-file.mjs";
import { askAgents, askPlace, askProduct, askProject, askProjects, askRepository, askSkills, askTargets, askWay, chooseStacks, SIMPLE } from "../wizard.mjs";
import { done, doneWhen, listOf, missing } from "./state.mjs";

const GROUP = "Your product";
const WAY = "way";
const SECTIONS = ["product", "repository", "agents", "places", "projects", "skills"];

const NOTES = {
  way: (way) => (way === SIMPLE ? "everything is suggested" : "every question"),
  product: ({ title, name, package: base }) => `${title} · ${name} · ${base}`,
  repository: ({ host = "github", address, owner, name }) => `${owner}/${name} · ${address || host}`,
  agents: ({ tools, ci_runner: runner, connectors = {} }) => [tools.join(", ") || "none", `on the server: ${runner === "none" ? "nobody" : runner}`, listOf(Object.keys(connectors))].filter(Boolean).join(" · "),
  places: ({ targets }) => Object.keys(targets).join(", ") || "nowhere yet",
  projects: (projects) => listOf(projects.map((project) => project.name)) || "none",
  skills: (names) => listOf(names) || "only those of the factory",
};

const answersIn = ({ isCreated, draft, raw, config }) =>
  isCreated
    ? { product: raw.product, repository: raw.repository, agents: raw.agents, places: { targets: raw.targets ?? {}, registry: raw.registry }, projects: raw.projects, skills: config.agents.skill_packs }
    : draft;

const staleAfter = {
  way: (before, after) => before && before !== after && SECTIONS,
  product: (before, after) => before?.name !== after.name && ["projects", "skills"],
  places: (before, after) => Object.keys(before?.targets ?? {}).some((name) => !after.targets[name]) && ["projects", "skills"],
  projects: () => ["skills"],
};

const askFirst = (id, askIt) => async ({ prompt, facts, memory, root }) => {
  const machine = { ...readMachine(root), product: facts.draft.product?.name };
  const asking = remembering(prompt, {
    known: memory.read().answers[id] ?? {},
    save: (key, value) => memory.answer(id, key, value),
    replay: !facts.draft[id],
  });
  const answer = await askIt(id !== WAY && facts.draft.way === SIMPLE ? suggesting(asking) : asking, machine, facts.draft, memory, root);
  const stale = staleAfter[id]?.(facts.draft[id], answer);
  if (stale) memory.forget(...stale);
  memory.decide({ [id]: answer });
};

const ASK = {
  way: (prompt) => askWay(prompt),
  product: (prompt, machine) => askProduct(prompt, machine),
  repository: (prompt, machine) => askRepository(prompt, machine),
  agents: (prompt, machine, draft) => askAgents(prompt, machine, draft.repository),
  places: (prompt, machine, draft, memory) => askTargets(prompt, machine, { product: draft.product, repository: draft.repository, vault: memory }),
  projects: (prompt, machine, draft) => askProjects(prompt, { product: draft.product, targets: draft.places.targets, runner: draft.agents.ci_runner, isSimple: draft.way === SIMPLE }),
  skills: (prompt, machine, draft, memory, root) => askSkills(prompt, { root, projects: draft.projects }),
};

export const addProjects = async ({ prompt, facts, root }) => {
  const known = { product: facts.raw.product, targets: facts.raw.targets ?? {}, projects: [...facts.raw.projects], runner: facts.raw.agents?.ci_runner };
  const added = [];
  for (const stack of await chooseStacks(prompt)) {
    const project = await askProject(prompt, known, stack);
    known.projects.push(project);
    added.push(project);
  }
  if (added.length === 0) return prompt.tell("Nothing was changed.");
  refuseProblems(root, { ...facts.raw, projects: known.projects });
  const { created, packs } = await applyAnswers(root, { projects: added });
  prompt.tell(`\nCreated ${created.join(", ")}.`);
  if (packs.length > 0) prompt.tell(`Skill packs that fit came along: ${packs.join(", ")}.`);
  return undefined;
};

const choosePlaces = async ({ prompt, facts, memory, root }, bring) => {
  const { targets, registry } = await askTargets(prompt, readMachine(root), { product: facts.raw.product, repository: facts.raw.repository, vault: memory, bring });
  const known = facts.raw.targets ?? {};
  const added = Object.entries(targets).filter(([name]) => !known[name]);
  if (added.length === 0) return prompt.tell("These places are in factory.yml already. Change their details there, then run make factory-sync.");
  const everywhere = { ...known, ...Object.fromEntries(added) };
  const moves = [];
  for (const unit of facts.config.units.filter((candidate) => candidate.role !== "mobile" && !known[candidate.target])) {
    moves.push([unit, await askPlace(prompt, everywhere, unit.name)]);
  }
  await changeFactoryFile(root, (text) => {
    const placed = added.reduce((current, [name, target]) => withTarget(current, name, target), withValues(text, "registry", registry));
    return moves.reduce((current, [unit, values]) => withUnitValues(current, unit, values), placed);
  });
  return prompt.tell("factory.yml and the workflows know the new places.");
};

const addPlaces = (session) => whileBorrowing(session.root, (bring) => choosePlaces(session, bring));

const CHANGE = {
  product: async ({ prompt }) =>
    prompt.tell("The names are part of every project now. The description and the title are settings: make settings, or Settings in the panel."),
  repository: async ({ prompt, facts, root }) => {
    const repository = await askRepository(prompt, { ...readMachine(root), repository: facts.raw.repository });
    await changeFactoryFile(root, (text) => withValues(text, "repository", repository));
  },
  agents: async ({ prompt, facts, root }) => {
    const agents = await askAgents(prompt, { agentTools: facts.raw.agents.tools }, facts.raw.repository, facts.raw.agents.connectors);
    await changeFactoryFile(root, (text) => withValues(text, "agents", agents));
  },
  places: addPlaces,
  projects: addProjects,
  skills: async ({ prompt, facts, root }) => {
    const names = await askSkills(prompt, { root, projects: facts.raw.projects, chosen: facts.config.agents.skill_packs });
    await changeFactoryFile(root, (text) => withValues(text, "agents", { skill_packs: names }));
  },
};

const TITLES = {
  way: "How to set it up",
  product: "Name of the product",
  repository: "Where the code is kept",
  agents: "Which AI writes the code",
  places: "Where it runs",
  projects: "Projects",
  skills: "Skills",
};

const NEEDS = { product: [WAY], agents: ["repository"], places: ["product", "repository"], projects: ["product", "agents", "places"], skills: ["projects"] };

const create = async ({ prompt, facts, root }) => {
  const { places, skills, way, ...draft } = facts.draft;
  const answers = { ...draft, ...places, agents: { ...draft.agents, skill_packs: skills } };
  const raw = { ...facts.raw, ...answers };
  refuseProblems(root, raw);
  prompt.say(`\n${summaryOf(expandConfig(raw, readStacks(root))).map((line) => `  ${line}`).join("\n")}\n`);
  if (!(await prompt.confirm("Create it?", true, { help: "Writes factory.yml, the projects, the workflows and the agent files into this folder. Nothing leaves this machine." }))) return;
  const { created } = await applyAnswers(root, answers);
  prompt.tell(`\nCreated ${created.join(", ") || "no project"}.`);
};

export const answerSteps = (facts) => {
  const answers = answersIn(facts);
  const asked = (facts.isCreated ? SECTIONS : [WAY, ...SECTIONS]).map((id) => ({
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
