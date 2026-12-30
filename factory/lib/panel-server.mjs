import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { Outdated, previewOf, readFactory, saveFactory } from "./factory-changes.mjs";
import { commandsOf } from "./commands.mjs";
import { readFacts } from "./facts.mjs";
import { loadConfig } from "./config.mjs";
import { openMemory } from "./memory.mjs";
import { changesOf } from "./render.mjs";
import { isInitialised } from "./setup.mjs";
import { progressOf, stepsOf } from "./steps.mjs";
import { Busy, createTalks } from "./talks.mjs";

const HOME = "127.0.0.1";
const PAGES = path.resolve(import.meta.dirname, "../panel");
const FILES = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/panel.css": ["panel.css", "text/css; charset=utf-8"],
  "/panel.js": ["panel.js", "text/javascript; charset=utf-8"],
  "/setting-guide.mjs": ["../lib/setting-guide.mjs", "text/javascript; charset=utf-8"],
  "/yaml-place.mjs": ["../lib/yaml-place.mjs", "text/javascript; charset=utf-8"],
  "/gabarito.woff2": ["fonts/gabarito.woff2", "font/woff2"],
  "/jetbrains-mono.woff2": ["fonts/jetbrains-mono.woff2", "font/woff2"],
};
const SAFE = {
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};
const PROGRAM = "p";
const LARGEST_BODY = 512 * 1024;
const LONGEST_WAIT = 20_000;
const KEPT_OPEN = 60_000;
const TALKS = { setup: "Set up your product", projects: "Add a project", apply: "Apply everything" };

class Refused extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const statusOf = (error) => {
  if (error instanceof Refused) return error.status;
  if (error instanceof Outdated || error instanceof Busy) return 409;
  return 422;
};

const bodyOf = async (request) => {
  const parts = [];
  let size = 0;
  for await (const part of request) {
    size += part.length;
    if (size <= LARGEST_BODY) parts.push(part);
  }
  if (size > LARGEST_BODY) throw new Refused(413, "This is too large for factory.yml.");
  try {
    return JSON.parse(Buffer.concat(parts).toString("utf8") || "{}");
  } catch {
    throw new Refused(400, "This is no JSON.");
  }
};

const stepView = ({ id, group, title, state, note, blockedBy, needsTerminal = false }) => ({ id, group, title, state, note, needsTerminal, waitsFor: blockedBy.map((step) => step.title) });

const commandView = ({ id, group, title, about, isProgram = false }) => ({ id, group, title, about, isProgram });

const overviewOf = async (root, memory) => {
  const facts = await readFacts(root, memory);
  const steps = stepsOf(facts);
  return {
    isCreated: facts.isCreated,
    name: facts.isCreated ? facts.raw.product.title || facts.raw.product.name : (facts.draft.product?.title ?? ""),
    steps: steps.map(stepView),
    progress: progressOf(steps),
    files: facts.isCreated ? changesOf(root, facts.config) : [],
    commands: facts.isCreated ? commandsOf(facts.config).map(commandView) : [],
  };
};

const without = (value, ...names) => Object.fromEntries(Object.entries(value).filter(([name]) => !names.includes(name)));

const fieldView = (field) => without(field, "keys", "check", "part");

const factoryView = (root) => {
  const { groups, ...factory } = readFactory(root);
  return { ...factory, isCreated: factory.problems.length > 0 || isInitialised(root), groups: groups.map((group) => ({ ...group, fields: group.fields.map(fieldView) })) };
};

const previewView = (preview) => without(preview, "text");

export const startPanel = async (root, { port = 0, talks = createTalks(root), programs = createTalks(root, undefined, PROGRAM) } = {}) => {
  const key = randomBytes(24).toString("base64url");
  const memory = openMemory(root);
  const whileQuiet = (work) => {
    if (talks.isRunning()) throw new Busy("A conversation is still open and may change factory.yml. Finish or stop it first.");
    return work();
  };

  const isAboutProgram = (id) => String(id).startsWith(PROGRAM);
  const laneOf = (id) => (isAboutProgram(id) ? programs : talks);

  const wantedTalk = async ({ what, step }) => {
    if (what === "command") return isInitialised(root) ? commandsOf(loadConfig(root)).find(({ id }) => id === step) : undefined;
    if (what === "step") return stepsOf(await readFacts(root, memory)).find(({ id }) => id === step);
    return TALKS[what] && { title: TALKS[what] };
  };

  const ACTIONS = {
    overview: async () => ({ ...(await overviewOf(root, memory)), talk: talks.current(), program: programs.current() }),
    factory: () => factoryView(root),
    preview: async (wanted) => previewView(await previewOf(root, wanted)),
    save: (wanted) => whileQuiet(async () => previewView(await saveFactory(root, wanted))),
    start: async (wanted) => {
      const { title, isProgram } = (await wantedTalk(wanted)) ?? {};
      if (!title) throw new Refused(404, "There is no such step.");
      return { title, id: (isProgram ? programs : talks).start({ what: wanted.what, step: wanted.step, title }) };
    },
    read: ({ id, after = 0 }) => laneOf(id).read(id, after, LONGEST_WAIT),
    answer: ({ id, question, value }) => (laneOf(id).answer(id, question, value), {}),
    stop: ({ id }) => (laneOf(id).stop(id), {}),
  };

  const isKeyRight = (given = "") => given.length === key.length && timingSafeEqual(Buffer.from(given), Buffer.from(key));

  const act = async (request, name) => {
    if (request.method !== "POST") throw new Refused(405, "Only POST.");
    if (!isKeyRight(request.headers["x-panel-key"])) throw new Refused(403, "Open the address that make panel printed.");
    if (!Object.hasOwn(ACTIONS, name)) throw new Refused(404, "Nothing here.");
    return ACTIONS[name](await bodyOf(request));
  };

  const answerTo = async (request, response) => {
    const send = (status, type, body) => response.writeHead(status, { ...SAFE, "Content-Type": type }).end(body);
    const sendJson = (status, body) => send(status, "application/json; charset=utf-8", JSON.stringify(body));
    try {
      if (request.headers.host !== `${HOME}:${server.address().port}`) throw new Refused(403, "This panel answers only on this machine.");
      const { pathname } = new URL(request.url, "http://localhost");
      if (pathname.startsWith("/api/")) return sendJson(200, await act(request, pathname.slice("/api/".length)));
      const file = Object.hasOwn(FILES, pathname) && FILES[pathname];
      if (!file) throw new Refused(404, "Nothing here.");
      return send(200, file[1], readFileSync(path.join(PAGES, file[0])));
    } catch (error) {
      return sendJson(statusOf(error), { problem: error.message });
    }
  };

  const server = createServer({ keepAliveTimeout: KEPT_OPEN }, answerTo);
  await new Promise((resolve, reject) => server.once("error", reject).listen(port, HOME, resolve));
  return {
    address: `http://${HOME}:${server.address().port}/#${key}`,
    stop: () => {
      talks.stopAll();
      programs.stopAll();
      server.closeAllConnections();
      server.close();
    },
  };
};
