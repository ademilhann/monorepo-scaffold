const COLORS = { high: "b60205", low: "0e8a16", neutral: "5319e7", warning: "fbca04" };

export const labelsOf = ({ ci: { labels } }) => [
  { name: labels.agent_ready, color: COLORS.neutral, description: "The coding agent in CI implements this issue" },
  { name: labels.risk_high, color: COLORS.high, description: "Touches something a mistake would hurt" },
  { name: labels.risk_low, color: COLORS.low, description: "A mistake would be easy to take back" },
  { name: labels.skip_tests, color: COLORS.warning, description: "The head commit asked for no tests" },
  { name: labels.release_auto, color: COLORS.low, description: "The release took it" },
  { name: labels.release_refused, color: COLORS.high, description: "The release refused it" },
  { name: labels.release_lock, color: COLORS.high, description: "Stops releases until it is closed" },
];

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
