import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { readEnvFile } from "./env-file.mjs";
import { envFolder } from "./local-env.mjs";
import { asGroup, inOwnGroup, isGroupAlive, isOnPath, startable, stopGroup } from "./system.mjs";

const HOST = "http://localhost";
const LOOK_EVERY = 300;
const PATIENCE_TO_STOP = 10_000;
const PATIENCE_FOR_BROWSER = 40_000;
const PATIENCE_FOR_ANSWER = 10_000;
const TIME_FOR_SCRIPTS = 5000;
const SHOWN_BODY = 600;
const SHOWN_LOG = 30;
const ROLES_WITH_PAGES = ["ui", "portal"];
const NO_ADDRESS = "mobile";
const MAC_CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const WINDOWS_PLACES = ["ProgramFiles", "ProgramFiles(x86)", "LocalAppData"];
const WINDOWS_BROWSERS = ["Google/Chrome/Application/chrome.exe", "Microsoft/Edge/Application/msedge.exe"];
const BROWSERS = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", MAC_CHROME];
const CONSOLE_LINE = /CONSOLE[^\]]*\]\s*"(.*)", source: /;
const BROKEN = /^Uncaught|^Failed to load resource|^Refused to|has been blocked by/;

const pause = (time) => new Promise((resolve) => setTimeout(resolve, time));
const lastLines = (text) => text.trimEnd().split("\n").slice(-SHOWN_LOG).join("\n");
const shortened = (text) => (text.length > SHOWN_BODY ? `${text.slice(0, SHOWN_BODY)}…` : text).trim();

export const freePort = () =>
  new Promise((resolve, reject) => {
    const server = createServer().once("error", reject);
    server.listen(0, () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

const windowsBrowsers = (env) => WINDOWS_BROWSERS.flatMap((browser) => WINDOWS_PLACES.filter((place) => env[place]).map((place) => path.join(env[place], browser)));

export const findBrowser = (env = process.env) =>
  [env.CHROMIUM_PATH, ...BROWSERS, ...windowsBrowsers(env)].filter(Boolean).find((command) => (path.isAbsolute(command) ? existsSync(command) : isOnPath(command)));

export const startCommandOf = (unit, port) => [
  "bash", "scripts/env/with-env.sh", "local", unit.name,
  ...(port ? ["env", `PORT=${port}`] : []),
  "make", "-C", unit.path, "dev", ...(unit.app ? [`APP=${unit.app}`] : []),
];

export const start = (root, command) => {
  const child = spawn(...asGroup(command), { cwd: root, ...inOwnGroup, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  let isOver = false;
  const keep = (part) => (log += part);
  child.stdout.on("data", keep);
  child.stderr.on("data", keep);
  child.on("exit", () => (isOver = true));
  child.on("error", (error) => ((isOver = true), keep(error.message)));
  const signal = (name) => isGroupAlive(child.pid) && stopGroup(child.pid, name);
  return {
    log: () => log,
    isOver: () => isOver,
    stop: async () => {
      if (!child.pid) return;
      signal("SIGTERM");
      const deadline = Date.now() + PATIENCE_TO_STOP;
      while (isGroupAlive(child.pid) && Date.now() < deadline) await pause(LOOK_EVERY / 3);
      signal("SIGKILL");
    },
  };
};

const ask = async (address) => {
  const answer = await fetch(address, { headers: { connection: "close" }, signal: AbortSignal.timeout(PATIENCE_FOR_ANSWER) });
  return { status: answer.status, isGood: answer.ok, body: await answer.text() };
};

const isAnswering = (address) => ask(address).then(({ isGood }) => isGood, () => false);

const waitFor = async (program, address, seconds) => {
  const deadline = Date.now() + seconds * 1000;
  while (Date.now() < deadline) {
    if (await isAnswering(address)) return;
    if (program.isOver()) throw new Error(`it ended before it answered\n${lastLines(program.log())}`);
    await pause(LOOK_EVERY);
  }
  throw new Error(`no good answer at ${address} after ${seconds} seconds\n${lastLines(program.log())}`);
};

const wordsIn = (html) =>
  html
    .replace(/<(script|style|head)\b[^]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export const consoleOf = (log) => log.split("\n").flatMap((line) => CONSOLE_LINE.exec(line)?.[1] ?? []);

const runBrowser = (browser, args) =>
  new Promise((resolve) => {
    const profile = mkdtempSync(path.join(tmpdir(), "try-browser-"));
    const rights = process.getuid?.() === 0 ? ["--no-sandbox"] : [];
    const child = spawn(...startable(browser, ["--headless", "--disable-gpu", "--no-first-run", `--user-data-dir=${profile}`, ...rights, ...args]), { timeout: PATIENCE_FOR_BROWSER, killSignal: "SIGKILL" });
    let page = "";
    let log = "";
    child.stdout.on("data", (part) => (page += part));
    child.stderr.on("data", (part) => (log += part));
    const end = (status) => {
      rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
      resolve({ status, page, log });
    };
    child.on("error", () => end(1));
    child.on("close", end);
  });

export const lookAt = async (browser, address, picture) => {
  const patience = `--virtual-time-budget=${TIME_FOR_SCRIPTS}`;
  const [{ status, page, log }] = await Promise.all([
    runBrowser(browser, ["--enable-logging=stderr", "--log-level=0", patience, "--dump-dom", address]),
    runBrowser(browser, [patience, "--window-size=1280,900", "--hide-scrollbars", `--screenshot=${picture}`, address]),
  ]);
  return { isOpened: status === 0, words: wordsIn(page), said: consoleOf(log), picture: existsSync(picture) ? picture : "" };
};

const problemsOfPage = ({ isOpened, words, said }) => {
  if (!isOpened) return ["the browser could not open it"];
  return [...(words ? [] : ["the page is empty"]), ...said.filter((line) => BROKEN.test(line)).map((line) => `the console says: ${line}`)];
};

const openPage = async ({ browser, address, folder, index, say }) => {
  const page = await lookAt(browser, address, path.join(folder, `page-${index + 1}.png`));
  say(`  reads: ${shortened(page.words) || "nothing"}`);
  for (const line of page.said) say(`  console: ${line}`);
  if (page.picture) say(`  picture: ${page.picture}`);
  return problemsOfPage(page);
};

const openPath = async (place, options) => {
  const address = new URL(place, options.base).href;
  const { status, isGood, body } = await ask(address);
  options.say(`\n${status} ${place}`);
  if (!isGood) return [`${place} answered ${status}: ${shortened(body)}`];
  if (!/^\s*<(!doctype|html)/i.test(body)) {
    options.say(`  ${shortened(body)}`);
    return [];
  }
  if (!options.browser) {
    options.say("  not opened in a browser: there is none here. Set CHROMIUM_PATH");
    return [];
  }
  return (await openPage({ ...options, address })).map((problem) => `${place}: ${problem}`);
};

const runCommand = (root, command, base) =>
  new Promise((resolve) => {
    const child = spawn("bash", ["-c", command], { cwd: root, env: { ...process.env, UNIT_URL: base }, stdio: ["ignore", "inherit", "inherit"] });
    child.on("close", (status) => resolve(status === 0 ? [] : [`the command ended with ${status}`]));
  });

const readyPathOf = (unit) => (unit.role === "ui" ? "/" : unit.health.path);

const portInFile = (root, config, unit) => {
  const { [`${unit.key}__PORT`]: port } = readEnvFile(path.join(root, envFolder(config), "local.env"));
  if (!port) throw new Error(`${unit.name} has no port in local.env; run make env`);
  return Number(port);
};

const unitNamed = (config, name) => {
  const unit = config.units.find((candidate) => candidate.name === name);
  if (!unit) throw new Error(`there is no unit "${name}"; there are ${config.units.map((known) => known.name).join(", ")}`);
  if (unit.role === NO_ADDRESS) throw new Error(`${name} has no address to try. Open it with make dev-${name}`);
  return unit;
};

export const tryUnit = async ({ root, config, name, open = [], run = "", companions = [], seconds, browser = findBrowser(), commandOf = startCommandOf, say, onStart = () => {} }) => {
  const unit = unitNamed(config, name);
  const others = companions.map((other) => unitNamed(config, other));
  const programs = [];
  const launch = async (one, port, isOwn) => {
    const program = start(root, commandOf(one, isOwn ? port : 0));
    programs.push(program);
    onStart(program);
    await waitFor(program, `${HOST}:${port}${readyPathOf(one)}`, seconds);
    say(`${one.name} answers on ${HOST}:${port}`);
  };
  try {
    for (const other of others) {
      const port = portInFile(root, config, other);
      if (await isAnswering(`${HOST}:${port}${readyPathOf(other)}`)) say(`${other.name} runs already on ${HOST}:${port}`);
      else await launch(other, port, false);
    }
    const port = await freePort();
    await launch(unit, port, true);
    const base = `${HOST}:${port}`;
    const hasPages = ROLES_WITH_PAGES.includes(unit.role);
    const folder = browser ? mkdtempSync(path.join(tmpdir(), "try-pages-")) : "";
    const places = open.length > 0 ? open : [hasPages ? "/" : readyPathOf(unit)];
    const problems = [];
    for (const [index, place] of places.entries()) problems.push(...(await openPath(place, { base, browser, folder, index, say })));
    if (run) problems.push(...(await runCommand(root, run, base)));
    const own = programs.at(-1);
    if (own.isOver()) problems.push(`${name} ended while it was tried\n${lastLines(own.log())}`);
    return problems;
  } finally {
    await Promise.all(programs.map((program) => program.stop()));
  }
};
