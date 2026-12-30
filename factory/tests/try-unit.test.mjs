import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { projectsMakefile } from "../lib/repository-files.mjs";
import { consoleOf, freePort, startCommandOf, tryUnit } from "../lib/try-unit.mjs";

const root = mkdtempSync(path.join(tmpdir(), "try-"));
after(() => rmSync(root, { recursive: true }));

const unitOf = (name, more = {}) => ({ name, key: name.toUpperCase().replaceAll("-", "_"), path: `code/${name}`, project: name, app: "", role: "api", health: { path: "/ready" }, ...more });
const config = { product: { name: "shop" }, projects: [], units: [unitOf("shop-api"), unitOf("shop-ui", { role: "ui", app: "web" }), unitOf("shop-mobile", { role: "mobile" })] };

const program = path.join(root, "program.mjs");
writeFileSync(
  program,
  `import { spawn } from "node:child_process";
import { createServer } from "node:http";
const child = spawn("sleep", ["60"]);
const pages = { "/ready": [200, "OK"], "/who": [200, String(child.pid)], "/": [200, "<!doctype html><body>Hello</body>"], "/broken": [500, "it broke"] };
createServer(({ url }, answer) => {
  if (url === "/end") process.exit(3);
  const [status, body] = pages[url] ?? [404, "nothing here"];
  answer.writeHead(status).end(body);
}).listen(process.argv[2]);
`,
);

const browser = path.join(root, "browser.sh");
const browserSaying = (page, line = "") => {
  writeFileSync(browser, `#!/usr/bin/env bash\ncat <<'PAGE'\n${page}\nPAGE\ncat >&2 <<'LOG'\n${line}\nLOG\n`);
  chmodSync(browser, 0o755);
  return browser;
};

const attempt = async (options) => {
  const said = [];
  const problems = await tryUnit({ root, config, name: "shop-api", seconds: 10, browser: "", commandOf: (unit, port) => ["node", program, String(port)], say: (line) => said.push(line), ...options });
  return { problems, said: said.join("\n") };
};

const isRunning = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

test("a unit is started on a free port, asked, and stopped with everything it started", async () => {
  const { problems, said } = await attempt({ open: ["/ready", "/who"] });
  assert.deepEqual(problems, []);
  assert.match(said, /200 \/ready\n {2}OK/);
  const [, pid] = /200 \/who\n {2}(\d+)/.exec(said);
  assert.equal(isRunning(Number(pid)), false);
});

test("an answer that is not good, and a command that fails, are problems", async () => {
  const { problems } = await attempt({ open: ["/broken", "/none"], run: "exit 4" });
  assert.deepEqual(problems, ["/broken answered 500: it broke", "/none answered 404: nothing here", "the command ended with 4"]);
});

test("a command finds the unit at UNIT_URL", async () => {
  assert.deepEqual((await attempt({ run: 'node -e "fetch(process.env.UNIT_URL).then(({ ok }) => process.exit(ok ? 0 : 1))"' })).problems, []);
});

test("a unit that ends while it is tried does not pass", async () => {
  const { problems } = await attempt({ run: "node -e 'fetch(process.env.UNIT_URL + \"/end\").catch(() => {})'; sleep 0.3" });
  assert.match(problems.join("\n"), /shop-api ended while it was tried/);
});

test("a unit that does not start shows what it said", async () => {
  await assert.rejects(attempt({ commandOf: () => ["bash", "-c", "echo no key; exit 1"] }), /ended before it answered\nno key/);
  await assert.rejects(attempt({ seconds: 1, commandOf: () => ["bash", "-c", "echo waiting; sleep 30"] }), /no good answer[^]*waiting/);
});

test("a page is read in a browser, and what breaks there is a problem", async () => {
  const page = "<html><head><title>x</title></head><body><h1>Hello</h1><script>no()</script></body></html>";
  const good = await attempt({ name: "shop-ui", browser: browserSaying(page, '[1:2:INFO:CONSOLE:1] "[vite] connected.", source: http://x (1)') });
  assert.deepEqual(good.problems, []);
  assert.match(good.said, /reads: Hello\n {2}console: \[vite\] connected\./);
  const line = '[1:2:ERROR:CONSOLE(9)] "Uncaught TypeError: folders is null", source: http://x (9)';
  assert.deepEqual((await attempt({ name: "shop-ui", browser: browserSaying("<html><body><div></div></body></html>", line) })).problems, [
    "/: the page is empty",
    "/: the console says: Uncaught TypeError: folders is null",
  ]);
});

test("without a browser it says that nobody looked at the page", async () => {
  assert.match((await attempt({ name: "shop-ui" })).said, /not opened in a browser/);
});

test("lines of the browser itself are not the console of the page", () => {
  assert.deepEqual(consoleOf('[1:2:ERROR:dbus/bus.cc:408] Failed to connect\n[3:4:INFO:CONSOLE(1)] "hi", source: a (1)'), ["hi"]);
});

test("another unit it needs runs on its own port, or is used when it runs already", async () => {
  mkdirSync(path.join(root, ".shop"), { recursive: true });
  const port = await freePort();
  writeFileSync(path.join(root, ".shop/local.env"), `SHOP_API__PORT=${port}\n`);
  const commandOf = (unit, own) => ["node", program, String(own || port)];
  const options = { name: "shop-ui", companions: ["shop-api"], commandOf };
  assert.match((await attempt(options)).said, new RegExp(`shop-api answers on http://localhost:${port}`));
  const server = createServer((request, answer) => answer.end("OK"));
  await new Promise((resolve) => server.listen(port, resolve));
  try {
    assert.match((await attempt(options)).said, /shop-api runs already/);
    assert.equal(server.listening, true);
  } finally {
    server.close();
  }
});

test("a wrong name and a mobile app are explained", async () => {
  await assert.rejects(attempt({ name: "shop" }), /no unit "shop"; there are shop-api/);
  await assert.rejects(attempt({ name: "shop-mobile" }), /make dev-shop-mobile/);
});

test("every unit with an address gets a target, and starts as make dev does", () => {
  const text = projectsMakefile({ ...config, projects: [] });
  assert.match(text, /^try-shop-ui: /m);
  assert.doesNotMatch(text, /^try-shop-mobile/m);
  assert.equal(startCommandOf(config.units[1], 5).join(" "), "bash scripts/env/with-env.sh local shop-ui env PORT=5 make -C code/shop-ui dev APP=web");
  assert.ok(existsSync(path.resolve(import.meta.dirname, "../../scripts/env/with-env.sh")));
});
