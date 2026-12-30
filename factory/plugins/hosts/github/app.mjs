import { createSign, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { areRequestsBuiltInCi } from "../../../lib/config.mjs";

const API = "https://api.github.com";
const LONGEST_NAME = 34;
const TOKEN_SECONDS = 300;
const CLOCK_DRIFT = 60;
const HEADERS = { Accept: "application/vnd.github+json", "User-Agent": "software-factory" };

const escaped = (text) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

const page = (body) =>
  `<!doctype html><meta charset="utf-8"><title>Software factory</title>` +
  `<style>body{font:18px/1.6 system-ui;display:grid;place-items:center;min-height:90vh;color:#1f2937;background:#f8fafc}button{font:inherit;padding:.6em 1.4em;border:0;border-radius:.6em;background:#111827;color:#fff}</style>` +
  `<main>${body}</main>`;

export const appNameOf = ({ repository }) => `${repository.owner}-${repository.name}-bot`.slice(0, LONGEST_NAME).replace(/-$/, "");

export const manifestOf = (config, redirect) => ({
  name: appNameOf(config),
  url: `https://github.com/${config.repository.owner}/${config.repository.name}`,
  redirect_url: redirect,
  public: false,
  default_permissions: { contents: "write", pull_requests: "write", issues: "write", metadata: "read", ...(areRequestsBuiltInCi(config) && { actions: "write" }) },
  default_events: [],
});

const newAppPage = ({ owner, isOrganization, state }) =>
  `https://github.com/${isOrganization ? `organizations/${owner}/` : ""}settings/apps/new?state=${state}`;

const formOf = (action, manifest) =>
  page(
    `<form id="f" action="${escaped(action)}" method="post"><input type="hidden" name="manifest" value="${escaped(JSON.stringify(manifest))}">` +
      `<button>Create the release bot on GitHub</button></form><script>document.getElementById("f").submit()</script>`,
  );

const exchange = async (code, api) => {
  const response = await fetch(`${api}/app-manifests/${encodeURIComponent(code)}/conversions`, { method: "POST", headers: HEADERS });
  if (!response.ok) throw new Error(`GitHub answered ${response.status} when it handed over the App.`);
  const { id, slug, pem } = await response.json();
  return { id, slug, key: pem };
};

export const startAppCreation = async (config, { isOrganization, api = API }) => {
  const state = randomBytes(16).toString("hex");
  const created = Promise.withResolvers();
  created.promise.catch(() => {});
  const server = createServer(async (request, response) => {
    const { pathname, searchParams } = new URL(request.url, "http://localhost");
    const answer = (status, body) => response.writeHead(status, { "Content-Type": "text/html; charset=utf-8" }).end(body);
    if (pathname === "/") {
      const redirect = `http://localhost:${server.address().port}/created`;
      return answer(200, formOf(newAppPage({ owner: config.repository.owner, isOrganization, state }), manifestOf(config, redirect)));
    }
    if (pathname !== "/created" || searchParams.get("state") !== state) return answer(404, page("Nothing here."));
    try {
      const app = await exchange(searchParams.get("code") ?? "", api);
      answer(200, page("<b>Done.</b> Go back to your terminal; this tab can be closed."));
      return created.resolve(app);
    } catch (error) {
      answer(502, page("GitHub did not hand over the App. Look at your terminal."));
      return created.reject(error);
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    address: `http://localhost:${server.address().port}/`,
    created: created.promise,
    stop: () => {
      server.close();
      server.closeAllConnections();
    },
  };
};

const encoded = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");

export const appToken = (id, key, now = Math.floor(Date.now() / 1000)) => {
  const content = `${encoded({ alg: "RS256", typ: "JWT" })}.${encoded({ iat: now - CLOCK_DRIFT, exp: now + TOKEN_SECONDS, iss: String(id) })}`;
  return `${content}.${createSign("RSA-SHA256").update(content).sign(key, "base64url")}`;
};

const asApp = (id, key, place, api) =>
  fetch(`${api}${place}`, { headers: { ...HEADERS, Authorization: `Bearer ${appToken(id, key)}` }, signal: AbortSignal.timeout(20_000) });

export const slugOf = async (id, key, api = API) => {
  const response = await asApp(id, key, "/app", api);
  if (!response.ok) throw new Error("GitHub does not know this App id with this key.");
  return (await response.json()).slug;
};

export const isInstalled = async (id, key, repository, api = API) => {
  try {
    return (await asApp(id, key, `/repos/${repository}/installation`, api)).ok;
  } catch {
    return false;
  }
};
