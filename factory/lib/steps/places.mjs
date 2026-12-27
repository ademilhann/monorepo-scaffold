import { randomBytes } from "node:crypto";
import { readEnvFile } from "../env-file.mjs";
import { fingerprintOf, probe } from "../facts.mjs";
import { withUnitValues } from "../factory-file.mjs";
import { coolifyAddress } from "../secrets.mjs";
import { coolify, railway } from "../services.mjs";
import { changeFactoryFile } from "../setup.mjs";
import { buildValueSteps } from "./github.mjs";
import { done, doneWhen, listOf, missing, optional } from "./state.mjs";

const GROUP = "Where it runs";
const PORT = "8080";
const SERVICES = { railway: "Railway", coolify: "Coolify" };

const connect = async ({ facts, memory, prompt, run }) => {
  const [target] = Object.values(facts.config.targets).filter(({ provider }) => provider === "kubernetes");
  if (target.auth === "digitalocean") {
    prompt.tell(`doctl adds ${target.cluster} to the clusters kubectl knows.\n`);
    if (!(await probe("doctl", ["account", "get"])).ok) run("doctl", ["auth", "init"]);
    if (!run("doctl", ["kubernetes", "cluster", "kubeconfig", "save", target.cluster])) {
      throw new Error("doctl could not reach the cluster. Install it from https://docs.digitalocean.com/reference/doctl and look at the name of the cluster in factory.yml.");
    }
    memory.confirm("context", (await probe("kubectl", ["config", "current-context"])).text);
    return;
  }
  const contexts = (await probe("kubectl", ["config", "get-contexts", "-o", "name"])).text.split("\n").filter(Boolean);
  if (contexts.length === 0) throw new Error("kubectl knows no cluster on this machine. Put the kubeconfig of your cluster into ~/.kube/config and come back.");
  const context = await prompt.chooseOne("Cluster of this product", contexts.map((value) => ({ value, label: value })), facts.cluster.context, {
    help: "The clusters kubectl knows on this machine. The next steps create things in the one you choose.",
  });
  run("kubectl", ["config", "use-context", context]);
  memory.confirm("context", context);
};

const bootstrap = async ({ facts, prompt, run }, spaces) => {
  prompt.tell(`Creates the namespace ${spaces.join(", ")} and the login that fetches your images, in the cluster ${facts.cluster.context}.\n`);
  if (!(await prompt.confirm("Create them?"))) return;
  if (!run("make", ["k8s-bootstrap"])) throw new Error("The cluster refused it. Look at the lines above.");
};

const entranceOf = async () => {
  const { ok, text } = await probe("kubectl", ["get", "services", "--all-namespaces", "-o", "json"]);
  if (!ok) return "";
  const [entrance] = JSON.parse(text).items.flatMap((service) => service.status?.loadBalancer?.ingress ?? []);
  return entrance?.ip ?? entrance?.hostname ?? "";
};

const pointNames = async ({ facts, prompt, run }) => {
  const unknown = facts.hosts.filter(({ isKnown }) => !isKnown).map(({ host }) => host);
  if (unknown.length === 0) return prompt.tell("Every address leads somewhere.");
  const entrance = await entranceOf();
  if (!entrance) return prompt.tell("The cluster has no public entrance yet. Install an ingress controller such as ingress-nginx, then come back: this step shows the address to point at.");
  const kind = /^[\d.]+$/.test(entrance) ? "A" : entrance.includes(":") ? "AAAA" : "CNAME";
  prompt.tell(`These records are missing at the company that manages your domain:\n\n${unknown.map((host) => `    ${kind.padEnd(6)}${host}  →  ${entrance}`).join("\n")}\n`);
  const domains = (await probe("doctl", ["compute", "domain", "list", "--format", "Domain", "--no-header"])).text.split("\n").filter(Boolean);
  const managed = unknown.map((host) => ({ host, domain: domains.find((domain) => host.endsWith(`.${domain}`)) })).filter(({ domain }) => domain);
  if (managed.length === 0) return prompt.tell("Add them there and come back. It can take some minutes until everyone sees them.");
  if (!(await prompt.confirm("Your DigitalOcean account manages this domain. Create them there?"))) return undefined;
  for (const { host, domain } of managed) {
    run("doctl", ["compute", "domain", "records", "create", domain, "--record-type", kind, "--record-name", host.slice(0, -domain.length - 1), "--record-data", kind === "CNAME" ? `${entrance}.` : entrance]);
  }
  return prompt.tell("Created. It can take some minutes until everyone sees them.");
};

const clusterSteps = (facts) => {
  const targets = Object.values(facts.config.targets).filter(({ provider }) => provider === "kubernetes");
  if (targets.length === 0) return [];
  const { cluster, confirmed, hosts } = facts;
  const spaces = [...new Set(targets.map((target) => target.namespace ?? "default"))];
  const absent = spaces.filter((space) => !cluster.spaces.has(space));
  const unknown = hosts.filter(({ isKnown }) => !isKnown).map(({ host }) => host);
  return [
    {
      id: "cluster",
      group: GROUP,
      title: "Connect to the cluster",
      needs: ["tool-kubectl"],
      status: () => {
        if (!confirmed.context || confirmed.context !== cluster.context) return missing(cluster.context ? `kubectl works on ${cluster.context}: is it this one?` : "kubectl knows no cluster");
        return doneWhen(cluster.isReached, cluster.context, `${cluster.context} does not answer`);
      },
      run: connect,
    },
    {
      id: "bootstrap",
      group: GROUP,
      title: "Prepare the cluster",
      needs: ["cluster"],
      status: () => doneWhen(absent.length === 0, `namespace ${spaces.join(", ")}`, `no namespace ${absent.join(", ")}`),
      run: (session) => bootstrap(session, spaces),
    },
    ...(hosts.length > 0
      ? [{ id: "dns", group: GROUP, title: "Addresses", needs: ["cluster"], status: () => doneWhen(unknown.length === 0, listOf(hosts.map(({ host }) => host), 2), `${listOf(unknown, 2)} leads nowhere`), run: pointNames }]
      : []),
  ];
};

const save = (root, unit, values) => changeFactoryFile(root, (text) => withUnitValues(text, unit, values));

const setUpRailway = async ({ prompt, root }, units, token) => {
  const api = railway(token);
  const place = await api.place();
  const known = await api.services(place);
  for (const unit of units) {
    const id = known.find(({ name }) => name === unit.name)?.id ?? (await api.createService(place, unit.name));
    await api.setValues(place, id, { PORT });
    const url = unit.url || ((await prompt.confirm(`Give ${unit.name} a free address of Railway?`)) ? await api.createAddress(place, id) : "");
    save(root, unit, { service_id: id, ...(url && { url }) });
    prompt.answered(unit.name, url || id);
  }
  prompt.tell("\nPrivate images need their login in the settings of each service, under Source. Public ones need nothing.");
};

const chooseThing = (prompt, question, things, help) => {
  if (things.length === 0) throw new Error(`Coolify has nothing to choose for "${question}". Create one there and come back.`);
  if (things.length === 1) return things[0].uuid;
  return prompt.chooseOne(question, things.map(({ uuid, name }) => ({ value: uuid, label: name })), things[0].uuid, { help });
};

const setUpCoolify = async ({ facts, prompt, root }, units, token) => {
  const api = coolify(coolifyAddress(facts.config), token);
  const [known, projects, servers] = await Promise.all([api.applications(), api.projects(), api.servers()]);
  const project = await chooseThing(prompt, "Coolify project", projects, "The applications are created in its production environment.");
  const server = await chooseThing(prompt, "Coolify server", servers, "The machine the containers run on.");
  for (const unit of units) {
    const id = known.find(({ name }) => name === unit.name)?.uuid ?? (await api.createApplication({ project, server, name: unit.name, image: unit.image, url: unit.url }));
    await api.setValues(id, { PORT });
    save(root, unit, { service_id: id });
    prompt.answered(unit.name, id);
  }
  prompt.tell("\nA private image needs its login on the server: docker login there once. Public ones need nothing.");
};

const SET_UP = { railway: setUpRailway, coolify: setUpCoolify };

const tokenOf = ({ memory, prompt }, name) =>
  memory.value(name) || prompt.secret(name, { help: "GitHub does not give a secret back, so this machine needs it once more. It is kept in deploy.env, which git ignores." });

const serviceSteps = ({ config }) =>
  Object.entries(SERVICES)
    .map(([provider, label]) => ({ provider, label, units: config.units.filter((unit) => unit.provider === provider) }))
    .filter(({ units }) => units.length > 0)
    .map(({ provider, label, units }) => {
      const absent = units.filter((unit) => !unit.service_id);
      const token = `${provider.toUpperCase()}_TOKEN`;
      return {
        id: `services-${provider}`,
        group: GROUP,
        title: `Services at ${label}`,
        status: () => doneWhen(absent.length === 0, listOf(units.map(({ name }) => name)), `no service for ${listOf(absent.map(({ name }) => name))}`),
        run: async (session) => {
          const { memory, prompt } = session;
          prompt.tell(`Looks for ${listOf(units.map(({ name }) => name))} at ${label} and creates what is missing, empty until the first release.\n`);
          if (absent.length === 0 || !(await prompt.confirm("Go on?"))) return;
          const value = await tokenOf(session, token);
          if (!value) return;
          memory.keep(token, value);
          await SET_UP[provider](session, absent, value);
        },
      };
    });

const required = (name, help, more = {}) => ({ name, help, ...more });

const pagesOf = ({ units }) => units.filter((unit) => unit.role === "ui" && unit.url).map((unit) => unit.url);

const SETTINGS = {
  requests: (unit, { bot, github, memory }) => [
    required("DATABASE_URL", "Address of a Postgres database, like postgres://user:password@host:5432/shop. The portal makes its own schema in it.", { isSecret: true }),
    required("ANTHROPIC_API_KEY", "Pays for the agents that talk and build. Create it at https://platform.claude.com under API keys.", { isSecret: true }),
    required("GITHUB_APP_ID", "The App that opens the pull requests; the release bot can do it.", { fallback: String(bot.id || "") }),
    required("GITHUB_APP_PRIVATE_KEY", "The key of that App, on one line with \\n for the line breaks.", { isSecret: true, ready: memory.readFile("release-bot.pem").trim().replaceAll("\n", "\\n") }),
    required("ADMIN_LOGIN", "The first user. This person invites the others.", { fallback: github.login }),
    required("ADMIN_NAME", "The name your colleagues see.", { fallback: github.login }),
    required("ADMIN_PASSWORD", "Made for you. You find it in the file named below.", { isSecret: true, ready: randomBytes(18).toString("base64url") }),
    required("SITE_URL", "Public address of the portal, for the links in its messages.", { fallback: unit.url }),
    required("TIME_ZONE", "Nobody gets a message at night. For example Europe/Berlin.", { fallback: Intl.DateTimeFormat().resolvedOptions().timeZone }),
  ],
  ai: () => [required("ANTHROPIC_API_KEY", "With it Claude answers in the chat, and every message costs money. Without it a scripted answer comes. Create it at https://platform.claude.com.", { isSecret: true, isOptional: true })],
  api: (unit, { config }) => {
    const pages = pagesOf(config);
    return pages.length > 0
      ? [required("CORS_ORIGIN", "The address of the page that may call this API. The star allows every page; choose it when several pages do.", { fallback: pages.length === 1 ? pages[0] : "*" })]
      : [];
  },
};

const settingsOf = (unit, facts) => SETTINGS[unit.stack in SETTINGS ? unit.stack : unit.role]?.(unit, facts) ?? [];

const deliver = async (session, unit, values) => {
  const { facts, memory } = session;
  if (unit.provider === "kubernetes") {
    const { namespace = "default" } = facts.config.targets[unit.target];
    const manifest = await probe("kubectl", ["create", "secret", "generic", `${unit.name}-env`, "-n", namespace, `--from-env-file=${memory.file(`${unit.name}.env`)}`, "--dry-run=client", "-o", "yaml"]);
    if (!manifest.ok) throw new Error(manifest.problem);
    return session.feed("kubectl", ["apply", "-f", "-"], manifest.text);
  }
  if (!unit.service_id) throw new Error(`Create the service of ${unit.name} first.`);
  const token = await tokenOf(session, `${unit.provider.toUpperCase()}_TOKEN`);
  if (unit.provider === "coolify") return coolify(coolifyAddress(facts.config), token).setValues(unit.service_id, values);
  const api = railway(token);
  return api.setValues(await api.place(), unit.service_id, values);
};

const askSettings = async (session, unit, settings) => {
  const { memory, prompt } = session;
  const file = `${unit.name}.env`;
  const known = readEnvFile(memory.file(file));
  const values = { ...known };
  for (const { name, help, isSecret, isOptional, fallback, ready } of settings) {
    const before = known[name] || ready;
    if (isSecret && before) {
      values[name] = before;
      prompt.answered(name, "ready");
      continue;
    }
    const check = (text) => (text || isOptional ? "" : "This one is needed.");
    values[name] = isSecret ? await prompt.secret(name, { help, check }) : await prompt.ask(name, { help, check, fallback: before || fallback });
    memory.writeFile(file, textOf(values));
  }
  memory.writeFile(file, textOf(values));
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value));
};

const textOf = (values) => `${Object.entries(values).filter(([, value]) => value).map(([name, value]) => `${name}=${value}`).join("\n")}\n`;

const settingSteps = (facts) =>
  facts.config.units
    .filter((unit) => ["kubernetes", ...Object.keys(SERVICES)].includes(unit.provider))
    .map((unit) => ({ unit, settings: settingsOf(unit, facts) }))
    .filter(({ settings }) => settings.length > 0)
    .map(({ unit, settings }) => {
      const file = `${unit.name}.env`;
      const isSent = Boolean(facts.confirmed[`sent-${unit.name}`]) && facts.confirmed[`sent-${unit.name}`] === fingerprintOf(facts.memory.readFile(file));
      const isNeeded = settings.some(({ isOptional }) => !isOptional);
      return {
        id: `settings-${unit.name}`,
        group: GROUP,
        title: `Settings of ${unit.name}`,
        needs: unit.provider === "kubernetes" ? ["bootstrap"] : [`services-${unit.provider}`],
        status: () => {
          if (isSent) return done(settings.map(({ name }) => name).slice(0, 2).join(", "));
          return (isNeeded ? missing : optional)(settings.map(({ name }) => name).slice(0, 3).join(", "));
        },
        run: async (session) => {
          const values = await askSettings(session, unit, settings);
          if (Object.keys(values).length === 0) return session.prompt.tell("Skipped for now.");
          session.prompt.tell(`\nThey are in ${session.memory.file(file)}, which git ignores.\n`);
          if (!(await session.prompt.confirm(`Send them to ${unit.provider}?`))) return undefined;
          await deliver(session, unit, values);
          session.memory.confirm(`sent-${unit.name}`, fingerprintOf(session.memory.readFile(file)));
          return session.prompt.tell("Sent. The next release uses them.");
        },
      };
    });

export const placeSteps = (facts) => (facts.isCreated ? [...clusterSteps(facts), ...serviceSteps(facts), ...buildValueSteps(facts, GROUP), ...settingSteps(facts)] : []);
