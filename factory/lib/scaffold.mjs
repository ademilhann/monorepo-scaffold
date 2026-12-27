import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { moduleOf } from "./config.mjs";

const LEFT_BEHIND = new Set(["node_modules", "dist", "target", ".venv", "__pycache__", ".expo", "ios", "android", "report"]);
const BINARY = /\.(png|jpg|jpeg|ico|webp|woff2?|ttf)$/;
const LOCK_FILE = /(^|\/)package-lock\.json$/;
const TEMPLATE_NAME = /\bms-(api|ui|mobile|ai|requests|custom)\b/g;
const TEMPLATE_PACKAGE = /\bcom\.ms\.(api|mobile)\b/g;
const TEMPLATE_GROUP = /\bcom\.ms\b/g;
const TEMPLATE_CUSTOM = /\bMS Custom\b/g;
const TEMPLATE_TITLE = /\bMS\b/g;
const TEMPLATE_KERNEL = "../ui/src/common";
const REACT_PART = "ui/react";
const OWN_KERNEL = "shared";

const isCopied = (source) => !LEFT_BEHIND.has(path.basename(source));

const filesBelow = (folder) =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name));

const rewrite = (file, change) => {
  const before = readFileSync(file, "utf8");
  const after = change(before);
  if (after !== before) writeFileSync(file, after);
};

const bundleId = (project) => project.package.replace(/_/g, "");

const pascal = (key) =>
  key
    .split("-")
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join("");

const spaced = (key) => pascal(key).replace(/(?<=[a-z0-9])(?=[A-Z])/g, " ");

const renamed = (text, product, project) =>
  text
    .replace(TEMPLATE_NAME, project.name)
    .replace(TEMPLATE_PACKAGE, (whole, template) => (template === "mobile" ? bundleId(project) : project.package))
    .replace(TEMPLATE_GROUP, product.package)
    .replace(TEMPLATE_CUSTOM, `${product.title} ${spaced(moduleOf(product, project.name))}`)
    .replace(TEMPLATE_TITLE, product.title);

const renameEverywhere = (folder, product, project) => {
  for (const file of filesBelow(folder).filter((candidate) => !BINARY.test(candidate))) {
    rewrite(file, (text) =>
      LOCK_FILE.test(file) ? text.replace(/"name": "ms-[a-z]+/g, `"name": "${project.name}`) : renamed(text, product, project),
    );
  }
};

const moveKotlinPackage = (folder, project) => {
  for (const source of ["src/main/kotlin", "src/test/kotlin"].map((part) => path.join(folder, part))) {
    const from = path.join(source, "com/ms/api");
    if (!existsSync(from)) continue;
    const parked = path.join(source, ".package");
    renameSync(from, parked);
    rmSync(path.join(source, "com"), { recursive: true });
    const to = path.join(source, ...project.package.split("."));
    mkdirSync(path.dirname(to), { recursive: true });
    renameSync(parked, to);
  }
};

const addApp = (folder, product, key) => {
  const component = `${pascal(key)}App`;
  for (const place of ["src/ui", "tests/unit/ui"]) {
    const to = path.join(folder, place, key);
    cpSync(path.join(folder, place, "web"), to, { recursive: true });
    for (const file of filesBelow(to)) {
      rewrite(file, (text) =>
        text
          .replace(/\bWebApp\b/g, component)
          .replaceAll("ui/web/", `ui/${key}/`)
          .replaceAll(`${product.title} Web`, `${product.title} ${spaced(key)}`),
      );
      const name = path.basename(file);
      if (name.startsWith("WebApp")) renameSync(file, path.join(to, name.replace("WebApp", component)));
    }
  }
};

const chooseApps = (folder, product, apps) => {
  const wanted = apps.map((app) => app.key);
  const present = readdirSync(path.join(folder, "src/ui"));
  for (const key of wanted.filter((candidate) => !present.includes(candidate))) addApp(folder, product, key);
  for (const key of present.filter((candidate) => !wanted.includes(candidate))) {
    for (const place of ["src/ui", "tests/unit/ui"]) rmSync(path.join(folder, place, key), { recursive: true });
  }
  rewrite(path.join(folder, "package.json"), (text) => {
    const manifest = JSON.parse(text);
    const { adminVersion: version, webVersion, ...rest } = manifest;
    const versions = Object.fromEntries(wanted.map((key) => [`${key}Version`, webVersion ?? version]));
    return `${JSON.stringify({ name: rest.name, private: true, type: rest.type, ...versions, ...rest }, null, 2)}\n`;
  });
  if (wanted.includes("web")) return;
  rewrite(path.join(folder, "vite.config.ts"), (text) => text.replace('?? "web"', `?? "${wanted[0]}"`));
  for (const file of ["Makefile", "AGENTS.md"]) {
    rewrite(path.join(folder, file), (text) =>
      text.replace("APP ?= web", `APP ?= ${wanted[0]}`).replaceAll("APP=web", `APP=${wanted[0]}`),
    );
  }
};

const connectKernel = (root, folder, config, project) => {
  const source = config.projects.find((candidate) => candidate.name === project.shares_with);
  const kernel = path.join(root, "templates/ui/src/common");
  const target = source
    ? path.relative(folder, path.join(root, source.path, "src/common")).split(path.sep).join("/")
    : `./${OWN_KERNEL}`;
  if (!source) {
    cpSync(kernel, path.join(folder, OWN_KERNEL), {
      recursive: true,
      filter: (file) => !file.startsWith(path.join(kernel, REACT_PART)),
    });
  }
  rewrite(path.join(folder, "tsconfig.json"), (text) => text.replace(TEMPLATE_KERNEL, target));
};

const FINISH = {
  "api-kotlin": ({ folder, project }) => moveKotlinPackage(folder, project),
  ui: ({ folder, config, project }) => chooseApps(folder, config.product, project.apps),
  mobile: ({ root, folder, config, project }) => connectKernel(root, folder, config, project),
};

export const createProject = (root, config, project) => {
  const folder = path.join(root, project.path);
  if (existsSync(folder)) throw new Error(`${project.path} already exists`);
  cpSync(path.join(root, "templates", project.template), folder, { recursive: true, filter: isCopied });
  renameEverywhere(folder, config.product, project);
  FINISH[project.template]?.({ root, folder, config, project });
  return project.path;
};
