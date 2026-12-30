import { randomBytes } from "node:crypto";
import { readEnvFile } from "../env-file.mjs";
import { fingerprintOf } from "../facts.mjs";
import { DATABASES, PROVIDERS, TARGETS } from "../plugins.mjs";
import { SETUPS } from "../target-setups.mjs";
import { buildValueSteps } from "./host.mjs";
import { GROUP } from "./services.mjs";
import { done, missing, optional } from "./state.mjs";

const required = (name, help, more = {}) => ({ name, help, ...more });

const pagesOf = ({ units }) => units.filter((unit) => unit.role === "ui" && unit.url).map((unit) => unit.url);

const databaseValue = (unit, purpose, more) => {
  const { title, address } = DATABASES.find(({ name }) => name === unit.database);
  return required("DATABASE_URL", `${purpose} Address of ${title}, like ${address.example}. ${address.how}`, { isSecret: true, ...more });
};

const modelValues = (unit, { note = "", isOptional = false } = {}) => {
  const { values } = PROVIDERS.find(({ name }) => name === unit.model);
  return [
    required("AI_PROVIDER", "", { fixed: unit.model }),
    ...values.map(({ name, help, example, secret, needed, optional: isExtra }) =>
      required(name, `${note && !isExtra && !needed ? `${note} ` : ""}${help}${example ? ` For example ${example}.` : ""}`, { isSecret: Boolean(secret), isOptional: Boolean(isExtra) || (isOptional && !needed) })),
  ];
};

const SETTINGS = {
  requests: (unit, { bot, host, memory }) => [
    databaseValue(unit, "Keeps the requests, the people and their files; the portal makes its own tables."),
    ...modelValues(unit),
    required("GITHUB_APP_ID", "The App that opens the pull requests; the release bot can do it.", { fallback: String(bot.id || "") }),
    required("GITHUB_APP_PRIVATE_KEY", "The key of that App, on one line with \\n for the line breaks.", { isSecret: true, ready: memory.readFile("release-bot.pem").trim().replaceAll("\n", "\\n") }),
    required("ADMIN_LOGIN", "The first user. This person invites the others.", { fallback: host.login }),
    required("ADMIN_NAME", "The name your colleagues see.", { fallback: host.login }),
    required("ADMIN_PASSWORD", "Made for you. You find it in the file named below.", { isSecret: true, ready: randomBytes(18).toString("base64url") }),
    required("SITE_URL", "Public address of the portal, for the links in its messages.", { fallback: unit.url }),
    required("TIME_ZONE", "Nobody gets a message at night. For example Europe/Berlin.", { fallback: Intl.DateTimeFormat().resolvedOptions().timeZone }),
  ],
  ai: (unit) => [
    ...modelValues(unit, { note: "Without it a scripted answer comes.", isOptional: true }),
    databaseValue(unit, "Keeps the conversations. Without it a restart forgets them.", { isOptional: true }),
  ],
  api: (unit, { config }) => {
    const pages = pagesOf(config);
    return pages.length > 0
      ? [required("CORS_ORIGIN", "The address of the page that may call this API. The star allows every page; choose it when several pages do.", { fallback: pages.length === 1 ? pages[0] : "*" })]
      : [];
  },
};

const settingsOf = (unit, facts) => SETTINGS[unit.stack in SETTINGS ? unit.stack : unit.role]?.(unit, facts) ?? [];

const askSettings = async (session, unit, settings) => {
  const { memory, prompt } = session;
  const file = `${unit.name}.env`;
  const known = readEnvFile(memory.file(file));
  const values = { ...known };
  for (const { name, help, isSecret, isOptional, fallback, ready, fixed } of settings) {
    if (fixed) {
      values[name] = fixed;
      continue;
    }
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

const namesIn = (settings) => settings.filter(({ fixed }) => !fixed).map(({ name }) => name);

const settingSteps = (facts) =>
  facts.config.units
    .filter((unit) => unit.served)
    .map((unit) => ({ unit, settings: settingsOf(unit, facts) }))
    .filter(({ settings }) => settings.length > 0)
    .map(({ unit, settings }) => {
      const file = `${unit.name}.env`;
      const isSent = Boolean(facts.confirmed[`sent-${unit.name}`]) && facts.confirmed[`sent-${unit.name}`] === fingerprintOf(facts.memory.readFile(file));
      const isNeeded = settings.some(({ isOptional, fixed }) => !isOptional && !fixed);
      return {
        id: `settings-${unit.name}`,
        group: GROUP,
        title: `Settings of ${unit.name}`,
        needs: [SETUPS[unit.provider].PREPARED_BY],
        status: () => {
          if (isSent) return done(namesIn(settings).slice(0, 2).join(", "));
          return (isNeeded ? missing : optional)(namesIn(settings).slice(0, 3).join(", "));
        },
        run: async (session) => {
          const values = await askSettings(session, unit, settings);
          if (settings.every(({ name, fixed }) => fixed || !values[name])) return session.prompt.tell("Skipped for now.");
          session.prompt.tell(`\nThey are in ${session.memory.file(file)}, which git ignores.\n`);
          if (!(await session.prompt.confirm(`Send them to ${unit.provider}?`))) return undefined;
          await SETUPS[unit.provider].sendValues(session, unit, values);
          session.memory.confirm(`sent-${unit.name}`, fingerprintOf(session.memory.readFile(file)));
          return session.prompt.tell("Sent. The next release uses them.");
        },
      };
    });

export const placeSteps = (facts) => (facts.isCreated ? [...TARGETS.flatMap(({ name }) => SETUPS[name]?.steps(facts) ?? []), ...buildValueSteps(facts, GROUP), ...settingSteps(facts)] : []);
