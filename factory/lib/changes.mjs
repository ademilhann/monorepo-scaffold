import { spawnSync } from "node:child_process";

export const sendChanges = async (session) => {
  await session.runOne("commit");
  await session.runOne("push");
};

const gitIn = (root) => (...args) => {
  const { status, stdout, stderr } = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  if (status !== 0) throw new Error(stderr.trim() || `git ${args[0]} did not work.`);
  return stdout.trim();
};

export const takeLatest = (root, branch) => {
  const git = gitIn(root);
  if (git("status", "--porcelain")) throw new Error("You changed files that are not sent yet. Send your changes first, then get the newest version.");
  git("fetch", "--quiet", "origin");
  const before = git("rev-parse", "HEAD");
  if (git("rev-list", branch, "--not", "--remotes")) throw new Error(`There is work on ${branch} that was never sent. Send your changes first, then get the newest version.`);
  git("switch", "--quiet", branch);
  git("reset", "--quiet", "--keep", `origin/${branch}`);
  const after = git("rev-parse", "HEAD");
  return { isNew: before !== after, title: git("log", "-1", "--format=%s") };
};
