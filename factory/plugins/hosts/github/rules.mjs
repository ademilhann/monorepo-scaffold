const ADMIN_ROLE = 5;

export const rulesetOf = ({ repository, ci }) => ({
  name: "software factory",
  target: "branch",
  enforcement: "active",
  bypass_actors: [{ actor_id: ADMIN_ROLE, actor_type: "RepositoryRole", bypass_mode: "pull_request" }],
  conditions: { ref_name: { include: [`refs/heads/${repository.default_branch}`], exclude: [] } },
  rules: [
    { type: "deletion" },
    { type: "non_fast_forward" },
    {
      type: "pull_request",
      parameters: {
        required_approving_review_count: 0,
        dismiss_stale_reviews_on_push: true,
        require_code_owner_review: false,
        require_last_push_approval: false,
        required_review_thread_resolution: false,
      },
    },
    {
      type: "required_status_checks",
      parameters: {
        strict_required_status_checks_policy: false,
        required_status_checks: ci.release.required_checks.map((context) => ({ context })),
      },
    },
  ],
});

const partsOfRules = ({ enforcement, conditions, rules }) => {
  const checks = rules.find(({ type }) => type === "required_status_checks")?.parameters.required_status_checks ?? [];
  return JSON.stringify([
    enforcement,
    [...conditions.ref_name.include].sort(),
    rules.map(({ type }) => type).sort(),
    checks.map(({ context }) => context).sort(),
  ]);
};

export const doRulesDiffer = (config, found) => partsOfRules(found) !== partsOfRules(rulesetOf(config));
