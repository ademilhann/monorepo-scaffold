import assert from "node:assert/strict";
import { test } from "node:test";
import { suggesting } from "../lib/prompt.mjs";
import { askAgents, askProduct, askProjects, askRepository, askSkills, askTargets, nameFrom } from "../lib/wizard.mjs";

const machine = { repository: { host: "github", owner: "ada", name: "corner-shop" }, login: "ada", agentTools: ["claude"], clusters: [] };

const person = (answers) => {
  const asked = [];
  const answer = async (question, fallback) => {
    asked.push(question);
    return answers[question] ?? fallback;
  };
  return {
    asked,
    section: (title) => asked.push(`# ${title}`),
    ask: (question, { fallback = "" } = {}) => answer(question, fallback),
    chooseOne: (question, options, chosen) => answer(question, chosen),
    chooseMany: (question, options, chosen) => answer(question, chosen),
  };
};

const setUpWith = async (prompt, about = machine) => {
  const product = await askProduct(prompt, about);
  const repository = await askRepository(prompt, { ...about, product: product.name });
  const agents = await askAgents(prompt, about, repository);
  const { targets, registry } = await askTargets(prompt, about, { product, repository });
  const projects = await askProjects(prompt, { product, targets, runner: agents.ci_runner, isSimple: true });
  return { product, repository, agents, targets, registry, projects, skills: await askSkills(prompt, { root: ".", projects }) };
};

test("whoever wants suggestions answers three questions about the product", async () => {
  const { asked, ...prompt } = person({ "What is your product called?": "Köşe Fırını", "What do you want to build?": ["web"] });
  const answers = await setUpWith(suggesting(prompt));
  assert.deepEqual(asked, ["# The product", "What is your product called?", "What does it do? One sentence", "# Projects", "What do you want to build?"]);
  assert.deepEqual(answers.product, { name: "kose-firini", title: "Köşe Fırını", description: "", package: "com.kosefirini" });
  assert.deepEqual(answers.projects.map(({ name, stack }) => [name, stack]), [["kose-firini-api", "node"], ["kose-firini-ui", "react"]]);
  assert.deepEqual(answers.projects[1].apps, [{ key: "web" }]);
  assert.deepEqual(answers.agents.tools, ["claude"]);
  assert.deepEqual(answers.targets, {});
});

test("what nobody can suggest is asked all the same", async () => {
  const { asked, ...prompt } = person({ "What is your product called?": "Shop", "Owner of the repository": "ada", "Which AI writes the code?": ["gemini"], "What do you want to build?": ["mobile"] });
  const answers = await setUpWith(suggesting(prompt), { repository: { name: "", owner: "" }, login: "", agentTools: [], clusters: [] });
  assert.ok(asked.includes("Owner of the repository"));
  assert.ok(asked.includes("Which AI writes the code?"));
  assert.deepEqual(answers.agents.tools, ["gemini"]);
  assert.deepEqual(answers.projects.map(({ stack }) => stack), ["node", "react", "expo"]);
  assert.equal(answers.projects[2].shares_with, "shop-ui");
});

test("a title becomes a name folders can have", () => {
  assert.equal(nameFrom("Corner Shop"), "corner-shop");
  assert.equal(nameFrom("Çiğ Köfteci Ali Usta!"), "cig-kofteci-ali-usta");
  assert.equal(nameFrom("24 Hours"), "hours");
  assert.equal(nameFrom("店"), "");
});
