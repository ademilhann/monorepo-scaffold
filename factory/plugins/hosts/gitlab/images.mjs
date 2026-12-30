import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { DATABASES } from "../../../lib/plugins.mjs";

const DOCKER_VERSION = "28";
export const TRIVY_IMAGE = "aquasec/trivy:0.63.0";

const firstLine = (file) => (existsSync(file) ? readFileSync(file, "utf8").trim() : "");

export const nodeImage = (root, { ci }) => `node:${firstLine(path.join(root, ci.toolchains.node_version_file)).replace(/^v/, "") || "lts"}-bookworm`;

const goImage = (root, project) => {
  const file = path.join(root, project.path, "go.mod");
  const [, version] = /^go (\d+\.\d+)/m.exec(existsSync(file) ? readFileSync(file, "utf8") : "") ?? [];
  return `golang:${version ?? "1"}-bookworm`;
};

const IMAGES = {
  kotlin: (root, project, { ci }) => `maven:3-eclipse-temurin-${ci.toolchains.java}`,
  python: (root, project, { ci }) => `python:${ci.toolchains.python}-bookworm`,
  go: goImage,
  ai: goImage,
  requests: goImage,
};

export const imageOf = (root, config, project) => (IMAGES[project.stack] ?? ((place) => nodeImage(place, config)))(root, project, config);

const NEEDS_DATABASE = ["requests"];

export const servicesOf = ({ stack, database }) => {
  if (!NEEDS_DATABASE.includes(stack)) return {};
  const { image, alias, variables = {}, address } = DATABASES.find(({ name }) => name === database).test_service;
  return { ...(image && { services: [{ name: image, alias }] }), variables: { ...variables, TEST_DATABASE_URL: address } };
};

export const KEEP_RUNNING = { on_new_commit: "none" };

export const DOCKER_JOB = {
  image: { name: `docker:${DOCKER_VERSION}`, entrypoint: [""] },
  services: [{ name: `docker:${DOCKER_VERSION}-dind`, alias: "docker", command: ["--tls=false"] }],
  variables: { DOCKER_HOST: "tcp://docker:2375", DOCKER_TLS_CERTDIR: "", TRIVY_IMAGE },
};
