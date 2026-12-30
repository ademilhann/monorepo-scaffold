import assert from "node:assert/strict";
import { createPublicKey, createVerify, generateKeyPairSync } from "node:crypto";
import { createServer } from "node:http";
import { after, test } from "node:test";
import { appNameOf, appToken, isInstalled, manifestOf, startAppCreation } from "../plugins/hosts/github/app.mjs";
import { checkToken } from "../lib/services.mjs";
import { coolify } from "../plugins/targets/coolify/api.mjs";
import { railway } from "../plugins/targets/railway/api.mjs";

const config = { repository: { owner: "acme", name: "corner-shop" } };
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const key = privateKey.export({ type: "pkcs8", format: "pem" });

const seen = [];
const answers = {
  "POST /app-manifests/good/conversions": { id: 7, slug: "acme-bot", pem: key },
  "GET /repos/acme/corner-shop/installation": { id: 1 },
  "GET /api/v1/projects": [{ uuid: "p", name: "Shop" }],
  "POST /api/v1/applications/dockerimage": { uuid: "app-1" },
};
const server = createServer(async (request, response) => {
  const body = (await request.toArray()).join("");
  seen.push({ place: `${request.method} ${request.url}`, headers: request.headers, body: body && JSON.parse(body) });
  if (request.url === "/graphql") return response.end(JSON.stringify(request.headers["project-access-token"] === "good" ? { data: { projectToken: { projectId: "p", environmentId: "e" } } } : { errors: [{ message: "Not Authorized" }] }));
  const answer = answers[`${request.method} ${request.url}`];
  return response.writeHead(answer ? 200 : 404).end(JSON.stringify(answer ?? {}));
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const api = `http://127.0.0.1:${server.address().port}`;
after(() => server.close());

test("the browser is sent to GitHub with an App that may only do what the factory needs", async () => {
  const { default_permissions: rights, public: isPublic, hook_attributes: hook } = manifestOf(config, "http://localhost:1/created");
  assert.deepEqual(rights, { contents: "write", pull_requests: "write", issues: "write", metadata: "read" });
  assert.equal(isPublic, false);
  assert.equal(hook, undefined);
  assert.ok(appNameOf({ repository: { owner: "a-very-long-organization", name: "a-very-long-repository" } }).length <= 34);
});

test("the App comes back only with the state that was sent", async () => {
  const creation = await startAppCreation(config, { isOrganization: true, api });
  const form = await (await fetch(creation.address)).text();
  assert.match(form, /organizations\/acme\/settings\/apps\/new\?state=/);
  const [, state] = /state=(\w+)/.exec(form);
  assert.equal((await fetch(`${creation.address}created?code=good&state=wrong`)).status, 404);
  assert.equal((await fetch(`${creation.address}created?code=good&state=${state}`)).status, 200);
  assert.deepEqual(await creation.created, { id: 7, slug: "acme-bot", key });
  creation.stop();
});

test("the App signs in with a short-lived token of its own key", async () => {
  const token = appToken(7, key, 1000);
  const [head, body, signature] = token.split(".");
  assert.ok(createVerify("RSA-SHA256").update(`${head}.${body}`).verify(createPublicKey(publicKey.export({ type: "spki", format: "pem" })), signature, "base64url"));
  assert.deepEqual(JSON.parse(Buffer.from(body, "base64url")), { iat: 940, exp: 1300, iss: "7" });
  assert.equal(await isInstalled(7, key, "acme/corner-shop", api), true);
  assert.equal(await isInstalled(7, key, "acme/other", api), false);
});

test("Railway is asked with a project token", async () => {
  assert.deepEqual(await railway("good", `${api}/graphql`).place(), { projectId: "p", environmentId: "e" });
  await assert.rejects(railway("bad", `${api}/graphql`).place(), /Not Authorized/);
});

test("Coolify gets an application that waits for its first release", async () => {
  const id = await coolify(`${api}/`, "t").createApplication({ project: "p", server: "s", name: "shop-api", image: "ghcr.io/acme/shop-api", url: "" });
  assert.equal(id, "app-1");
  const { body, headers } = seen.at(-1);
  assert.equal(headers.authorization, "Bearer t");
  assert.equal(body.instant_deploy, false);
  assert.equal("domains" in body, false);
});

const coolifyAt = (url) => ({ targets: { home: { provider: "coolify", url } } });

test("a token nobody can check here is taken as it is", async () => {
  assert.deepEqual(await checkToken("EXPO_TOKEN", "x", {}), { problem: "", isChecked: false });
  assert.deepEqual(await checkToken("COOLIFY_TOKEN", "x", coolifyAt("http://127.0.0.1:9")), { problem: "", isChecked: false });
  assert.deepEqual(await checkToken("COOLIFY_TOKEN", "x", coolifyAt(api)), { problem: "", isChecked: true });
});
