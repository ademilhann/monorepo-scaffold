import assert from "node:assert/strict";
import { test } from "node:test";
import { renderTemplate } from "../lib/template.mjs";

const values = {
  product: { name: "acme" },
  names: ["a", "b"],
  ci: { branches: { agent_prefixes: ["claude/", "codex/"] } },
};

test("a token takes the value of its dotted key", () => {
  assert.equal(renderTemplate("name: %%product.name%%", values, {}), "name: acme");
});

test("a list becomes a flow sequence", () => {
  assert.equal(renderTemplate("%%json:names%%", values, {}), '["a","b"]');
});

test("an agent branch check covers every prefix", () => {
  assert.equal(
    renderTemplate("%%agent_branch:github.head_ref%%", values, {}),
    "startsWith(github.head_ref, 'claude/') || startsWith(github.head_ref, 'codex/')",
  );
});

test("a block is kept only when its flag is on", () => {
  const text = "a\n#% if mobile\nb\n#% else\nc\n#% end\nd";
  assert.equal(renderTemplate(text, values, { mobile: true }), "a\nb\nd");
  assert.equal(renderTemplate(text, values, { mobile: false }), "a\nc\nd");
});

test("a nested block needs both flags", () => {
  const text = "#% if a\n#% if b\nx\n#% end\n#% end";
  assert.equal(renderTemplate(text, values, { a: false, b: true }), "");
});

test("a mistake in a template is an error, not an empty value", () => {
  assert.throws(() => renderTemplate("%%nothing%%", values, {}), /unknown token/);
  assert.throws(() => renderTemplate("#% if nothing\n#% end", values, {}), /unknown flag/);
  assert.throws(() => renderTemplate("#% if a", values, { a: true }), /without "#% end"/);
});
