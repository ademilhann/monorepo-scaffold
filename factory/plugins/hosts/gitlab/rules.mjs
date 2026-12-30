const NOBODY = 0;
const MAINTAINER = 40;
const TITLE_AND_NUMBER = "%{title} (%{local_reference})";

export const settingsOf = () => ({
  merge_method: "merge",
  squash_option: "always",
  merge_commit_template: TITLE_AND_NUMBER,
  squash_commit_template: TITLE_AND_NUMBER,
  only_allow_merge_if_pipeline_succeeds: true,
  remove_source_branch_after_merge: true,
  ci_pipeline_variables_minimum_override_role: "maintainer",
});

export const openSettingsOf = (project) => Object.entries(settingsOf()).filter(([name, value]) => project[name] !== value).map(([name]) => name);

export const protectionsOf = ({ repository, ci }) => [
  { name: repository.default_branch, push: NOBODY, merge: MAINTAINER },
  { name: `${ci.branches.release_prefix}*`, push: MAINTAINER, merge: MAINTAINER },
];

const levelsOf = (rules = []) => rules.map(({ access_level: level }) => level).join();

const isAsWanted = (found, { push, merge }) =>
  !found.allow_force_push && levelsOf(found.push_access_levels) === String(push) && levelsOf(found.merge_access_levels) === String(merge);

export const openProtectionsOf = (config, branches) => {
  const known = new Map(branches.map((branch) => [branch.name, branch]));
  return protectionsOf(config)
    .filter((wanted) => !known.has(wanted.name) || !isAsWanted(known.get(wanted.name), wanted))
    .map((wanted) => ({ ...wanted, isKnown: known.has(wanted.name) }));
};
