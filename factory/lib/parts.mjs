import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { pagesOf, withNavigation } from "./docs.mjs";
import { onlyFor } from "./only.mjs";
import { contentOf, entriesIn, filesBelow, hasShelf, isBelow, isUntouched, putBack, readShelf, removeFile, SHELF, writeShelf } from "./shelf.mjs";
import { load } from "../vendor/js-yaml.mjs";

const PLUGINS = "factory/plugins";
const CONTENTS = "doc/README.md";
const WRITTEN = "factory/documents.json";
const GUIDE = "AGENTS.md";
const PROJECTS = /<!-- factory:projects -->[^]*?<!-- factory:end -->/;
const EMPTY_REGION = "<!-- factory:projects -->\n<!-- factory:end -->";
const NEVER_A_DOCUMENT = ["doc/superpowers", "doc/changelog"];
const API_STACKS = ["kotlin", "go", "node", "python"];
const PORTALS = ["ai", "requests"];
const DEFAULT_MODEL = "claude";
const DEFAULT_DATABASE = "postgres";
const NOBODY = "none";
const EVERY = "every";

const FOLDERS = { agents: "agent", connectors: "connector", databases: "database", hosts: "host", models: "model", packs: "pack", providers: "provider", registries: "registry", steps: "step", targets: "target" };

const SKILLS = {
  "new-api-slice": API_STACKS,
  "db-migration": [...API_STACKS, ...PORTALS],
  "new-ui-page": ["react"],
  "new-mobile-screen": ["expo"],
  "mobile-release": ["expo"],
};

const FOR_THE_FACTORY = ["templates", "factory/tests"];
const OPTIONAL_FILES = { "scripts/deploy/k8s-bootstrap.sh": "target.kubernetes", "make/kubernetes.mk": "target.kubernetes" };

const named = (kind, names) => names.filter((name) => name && name !== NOBODY).map((name) => `${kind}.${name}`);

export const chosenIn = (raw) => {
  const { agents = {}, projects = [], targets = {} } = raw;
  const jobs = [...Object.values(agents.jobs ?? {}), ...Object.values(agents.roles ?? {})];
  const portals = projects.filter(({ stack }) => PORTALS.includes(stack));
  return new Set([
    ...named("agent", [...(agents.tools ?? []), agents.ci_runner, ...jobs.map((job) => job?.tool)]),
    ...named("connector", Object.keys(agents.connectors ?? {})),
    ...named("database", portals.map(({ database = DEFAULT_DATABASE }) => database)),
    ...named("host", [raw.repository?.host ?? "github"]),
    ...named("model", Object.values(agents.servers ?? {}).map((server) => server?.provider)),
    ...named("pack", agents.skill_packs ?? [EVERY]),
    ...named("provider", portals.map(({ model = DEFAULT_MODEL }) => model)),
    ...named("registry", [raw.registry?.provider ?? "ghcr"]),
    ...named("stack", projects.map(({ stack }) => stack)),
    ...named("step", raw.ci?.steps ?? [EVERY]),
    ...named("target", Object.values(targets).map((target) => target?.provider)),
  ]);
};

const ownerOf = (file) => {
  const [, folder, name] = /^factory\/plugins\/([^/]+)\/([^/]+)\//.exec(file) ?? [];
  if (folder) return { kind: FOLDERS[folder], names: [name] };
  const [, stack] = /^factory\/roles\/reviewer-(.+)\.md$/.exec(file) ?? [];
  if (stack && stack !== "custom") return { kind: "stack", names: [stack] };
  const [, skill] = /^factory\/skills\/([^/]+)\//.exec(file) ?? [];
  if (SKILLS[skill]) return { kind: "stack", names: SKILLS[skill] };
  return undefined;
};

const isForTheFactory = (file) => FOR_THE_FACTORY.some((place) => isBelow(file, place)) || /^scripts\/[^/]+\/tests\//.test(file);

export const isDocument = (file) => isBelow(file, "doc") && !NEVER_A_DOCUMENT.some((place) => isBelow(file, place));

const isInstruction = (file) => file === GUIDE || /^factory\/(?:skills\/.+|roles\/[^/]+)\.md$/.test(file);

export const isWritten = (file) => (isDocument(file) && file.endsWith(".md")) || isInstruction(file);

export const isOptional = (file) => isForTheFactory(file) || Boolean(ownerOf(file)) || file in OPTIONAL_FILES;

const isWanted = (file, chosen) => {
  if (isForTheFactory(file)) return false;
  if (OPTIONAL_FILES[file]) return chosen.has(OPTIONAL_FILES[file]);
  const { kind, names } = ownerOf(file);
  return names.some((name) => chosen.has(`${kind}.${name}`)) || chosen.has(`${kind}.${EVERY}`);
};

const isOwnPack = (root) => {
  const own = new Map();
  return (file) => {
    const [folder] = /^factory\/plugins\/packs\/[^/]+/.exec(file) ?? [];
    if (!folder) return false;
    if (!own.has(folder)) own.set(folder, Boolean(load(readFileSync(path.join(root, folder, "plugin.yml"), "utf8")).own));
    return own.get(folder);
  };
};

export const isShelved = (file) => isOptional(file) || isDocument(file) || isInstruction(file);

export const fillShelf = (root) => {
  const isOwn = isOwnPack(root);
  const entries = entriesIn(root, ["templates", "factory/tests", "factory/plugins", "factory/roles", "factory/skills", "scripts", "make", "doc", GUIDE]);
  writeShelf(root, Object.fromEntries(Object.entries(entries).filter(([file]) => isShelved(file) && !isOwn(file))));
};

export const documentsFor = (entries, chosen) => {
  const texts = Object.entries(entries).filter(([file]) => isWritten(file) && (!isOptional(file) || isWanted(file, chosen)));
  const contents = onlyFor(entries[CONTENTS]?.text ?? "", chosen);
  const pages = pagesOf(contents);
  const isListed = new Set(pages.map(({ file }) => `doc/${file}`));
  const isKnown = new Set(pagesOf(entries[CONTENTS]?.text ?? "").map(({ file }) => `doc/${file}`));
  return Object.fromEntries(
    texts
      .filter(([file]) => !isKnown.has(file) || isListed.has(file))
      .map(([file, { text }]) => [file, isListed.has(file) ? withNavigation(onlyFor(text, chosen), pages, file.slice("doc/".length)) : onlyFor(text, chosen)]),
  );
};

export const viewOf = (entries, chosen) => {
  const parts = Object.entries(entries).filter(([file]) => !isWritten(file) && (!isOptional(file) || isWanted(file, chosen)));
  const written = Object.entries(documentsFor(entries, chosen)).map(([file, text]) => [file, { ...entries[file], text }]);
  return Object.fromEntries([...parts, ...written]);
};

const fingerprint = (text) => createHash("sha256").update(text).digest("hex").slice(0, 16);
const readWritten = (root) => (existsSync(path.join(root, WRITTEN)) ? JSON.parse(readFileSync(path.join(root, WRITTEN), "utf8")) : {});

const rawAt = (root, file) => (existsSync(path.join(root, file)) ? readFileSync(path.join(root, file), "utf8") : undefined);
const withRegionOf = (text, other) => text.replace(PROJECTS, () => PROJECTS.exec(other ?? "")?.[0] ?? EMPTY_REGION);
const textAt = (root, file) => {
  const text = rawAt(root, file);
  return file === GUIDE && text !== undefined ? withRegionOf(text) : text;
};

const isOurs = (here, original, known) => here === original?.text || fingerprint(here) === known;

const kindOf = (text, here) => {
  if (text === undefined) return "remove";
  return here === undefined ? "create" : "change";
};

const documentChanges = (root, shelf, chosen) => {
  const texts = documentsFor(shelf, chosen);
  const known = readWritten(root);
  const changes = [...new Set([...Object.keys(known), ...Object.keys(texts), ...Object.keys(shelf).filter((file) => isWritten(file) && !isOptional(file))])]
    .map((file) => ({ file, text: texts[file], here: textAt(root, file) }))
    .filter(({ file, text, here }) => text !== here && (here === undefined ? !(file in known) && !isOptional(file) : isOurs(here, shelf[file], known[file])))
    .map(({ file, text, here }) => ({ kind: kindOf(text, here), file, text }));
  return { changes, texts };
};

const placeOf = (file) => {
  const [plugin] = /^factory\/plugins\/[^/]+\/[^/]+/.exec(file) ?? [];
  const [skill] = /^factory\/skills\/[^/]+/.exec(file) ?? [];
  return plugin ?? skill ?? file;
};

const partChanges = (root, shelf, chosen) => {
  const files = Object.keys(shelf).filter(isOptional);
  const known = readWritten(root);
  const isSpare = (file) => isUntouched(root, file, shelf[file]) || (file in known && fingerprint(textAt(root, file)) === known[file]);
  const places = Map.groupBy(files, placeOf);
  return [...places].flatMap(([place, members]) => {
    const isThere = existsSync(path.join(root, place));
    if (isWanted(members[0], chosen)) return isThere ? [] : [{ kind: "create", file: place, members }];
    if (!isThere) return [];
    const present = filesBelow(root, place);
    return present.every(isSpare) ? [{ kind: "remove", file: place, members: present }] : [];
  });
};

export const partsToChange = (root, raw) => {
  if (!hasShelf(root)) return [];
  const shelf = readShelf(root);
  const chosen = chosenIn(raw);
  const parts = partChanges(root, shelf, chosen);
  const gone = parts.filter(({ kind }) => kind === "remove").map(({ file }) => file);
  const documents = documentChanges(root, shelf, chosen).changes.filter(({ file }) => !gone.some((place) => isBelow(file, place)));
  return [...parts, ...documents].map(({ kind, file }) => ({ kind, file }));
};

export const bringParts = (root, raw) => {
  if (!hasShelf(root)) return [];
  const shelf = readShelf(root);
  const missing = partChanges(root, shelf, chosenIn(raw)).filter(({ kind }) => kind === "create");
  for (const { members } of missing) for (const file of members) putBack(root, file, shelf[file]);
  return missing.map(({ file }) => file);
};

const dropParts = (root, raw) => {
  const shelf = readShelf(root);
  const spare = partChanges(root, shelf, chosenIn(raw)).filter(({ kind }) => kind === "remove");
  for (const { members } of spare) for (const file of members) removeFile(root, file);
};

const writeDocuments = (root, raw) => {
  const { changes, texts } = documentChanges(root, readShelf(root), chosenIn(raw));
  const known = readWritten(root);
  for (const { file, text } of changes) {
    if (text === undefined) removeFile(root, file);
    else putBack(root, file, { text: withRegionOf(text, rawAt(root, file)) });
  }
  const isSettled = ([file, text]) => file in known || textAt(root, file) === text;
  const written = Object.fromEntries(Object.entries(texts).filter(isSettled).map(([file, text]) => [file, fingerprint(text)]));
  writeFileSync(path.join(root, WRITTEN), `${JSON.stringify(written, null, 2)}\n`);
};

export const fitParts = (root, raw) => {
  if (!hasShelf(root)) return;
  bringParts(root, raw);
  dropParts(root, raw);
  writeDocuments(root, raw);
};

export const lendParts = (root, places) => {
  const shelf = readShelf(root);
  const wanted = Object.keys(shelf).filter((file) => places.some((place) => isBelow(file, place)) && !existsSync(path.join(root, file)));
  for (const file of wanted) putBack(root, file, shelf[file]);
  return wanted;
};

export const withFactoryFiles = async (root, places, work) => {
  const wanted = lendParts(root, places);
  try {
    return await work();
  } finally {
    for (const file of wanted) removeFile(root, file);
  }
};

export const unpack = (root, target) => {
  for (const [file, entry] of Object.entries(readShelf(root))) {
    if (!existsSync(path.join(target, file)) || isWritten(file)) putBack(target, file, entry);
  }
  removeFile(target, SHELF);
};

export const manifestsOnShelf = (root, folder) =>
  Object.entries(readShelf(root))
    .map(([file, entry]) => [new RegExp(`^${PLUGINS}/${folder}/([^/]+)/plugin\\.yml$`).exec(file)?.[1], entry])
    .filter(([name]) => name)
    .map(([name, entry]) => ({ name, text: contentOf(entry).toString("utf8") }));
