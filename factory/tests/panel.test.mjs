import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { request } from "node:http";
import path from "node:path";
import { after, before, test } from "node:test";
import { readRaw } from "../lib/config.mjs";
import { startPanel } from "../lib/panel-server.mjs";
import { createTalks } from "../lib/talks.mjs";
import { openShop } from "./shop.mjs";

const root = openShop();
const script = path.join(root, "talk.mjs");

const TALK = `
import { spawnSync } from "node:child_process";
process.on("message", ({ value }) => {
  process.send({ kind: "answered", id: 1, question: "Name", answer: value });
  spawnSync("sh", ["-c", "printf '\\\\033[31mred\\\\033[0m\\\\nlast'"], { stdio: ["ignore", "inherit", "inherit"] });
  process.send({ kind: "end", isDone: true, text: process.argv.slice(2).join(" ") }, () => process.exit(0));
});
process.send({ kind: "question", id: 1, type: "text", question: "Name" });
`;

let panel;
let origin;
let key;

before(async () => {
  writeFileSync(script, TALK);
  panel = await startPanel(root, { talks: createTalks(root, script) });
  const address = new URL(panel.address);
  origin = address.origin;
  key = address.hash.slice(1);
});

after(() => panel.stop());

const post = async (name, body = {}, headers = {}) => {
  const response = await fetch(`${origin}/api/${name}`, { method: "POST", headers: { "X-Panel-Key": key, ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
  return { status: response.status, ...(await response.json()) };
};

const statusFor = (host, place = "/") =>
  new Promise((resolve, reject) => request(`${origin}${place}`, { headers: { Host: host } }, (response) => resolve(response.resume().statusCode)).on("error", reject).end());

const allEvents = async (id, answered = 0) => {
  const events = [];
  for (;;) {
    const answer = await post("read", { id, after: events.length });
    events.push(...answer.events);
    if (!answer.isRunning || (answer.question && answer.question !== answered)) return { ...answer, events };
  }
};

test("nobody without the key gets an answer, and the page holds no key", async () => {
  for (const wrong of ["", "x", "x".repeat(key.length)]) assert.equal((await post("factory", {}, { "X-Panel-Key": wrong })).status, 403);
  const page = await fetch(origin);
  assert.equal(page.status, 200);
  assert.ok(!(await page.text()).includes(key));
  assert.match(page.headers.get("content-security-policy"), /default-src 'none'.*frame-ancestors 'none'/);
  assert.equal(page.headers.get("access-control-allow-origin"), null);
});

test("another name for this machine is refused, so that no website gets in", async () => {
  assert.equal(await statusFor("evil.example"), 403);
  assert.equal(await statusFor(new URL(origin).host), 200);
});

test("only the files of the page are served", async () => {
  for (const place of ["/../lib/panel-server.mjs", "/%2e%2e/bin/panel.mjs", "/factory.yml", "/constructor"]) assert.equal((await fetch(`${origin}${place}`)).status, 404, place);
  assert.equal((await post("constructor")).status, 404);
  assert.equal((await fetch(`${origin}/api/factory`, { headers: { "X-Panel-Key": key } })).status, 405);
});

test("a change is shown first, and saved only when factory.yml is still the same", async () => {
  const { version, groups } = await post("factory");
  assert.ok(groups.some(({ id }) => id === "team"));
  const wanted = { version, changes: { "agents.history_days": 60 } };
  const preview = await post("preview", wanted);
  assert.equal(preview.lines.length, 2);
  assert.equal(readRaw(root).agents.history_days, 180);
  assert.equal((await post("save", wanted)).status, 200);
  assert.equal(readRaw(root).agents.history_days, 60);
  const late = await post("save", { ...wanted, changes: { "agents.history_days": 90 } });
  assert.equal(late.status, 409);
  assert.equal(readRaw(root).agents.history_days, 60);
});

test("a body that is no JSON or too large is refused", async () => {
  assert.equal((await post("preview", "{")).status, 400);
  for (let round = 0; round < 20; round += 1) {
    assert.equal((await post("preview", { text: "x".repeat(3000 * 1024) })).status, 413);
    assert.equal((await post("preview", "{")).status, 400);
  }
});

test("a conversation runs beside the panel, one at a time, and shows what its commands print", async () => {
  const { id } = await post("start", { what: "projects" });
  const asked = await allEvents(id);
  assert.equal(asked.question, 1);
  assert.equal((await post("start", { what: "apply" })).status, 409);
  assert.equal((await post("save", { changes: {} })).status, 409);
  assert.equal((await post("answer", { id, question: 9, value: "x" })).status, 409);
  await post("answer", { id, question: 1, value: "shop" });
  const { events } = await allEvents(id, 1);
  assert.deepEqual(events.filter(({ kind }) => kind === "output").map(({ text }) => text), ["red", "last"]);
  assert.deepEqual(events.at(-1), { kind: "end", isDone: true, text: "projects " });
});

test("a conversation can be stopped", async () => {
  const { id } = await post("start", { what: "setup" });
  await allEvents(id);
  await post("stop", { id });
  const { events, isRunning } = await post("read", { id, after: 1 });
  assert.equal(isRunning, false);
  assert.match(events.at(-1).text, /Stopped/);
  assert.equal((await post("start", { what: "nothing" })).status, 404);
});
