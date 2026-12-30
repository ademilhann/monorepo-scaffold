const TOKEN = /%%([a-zA-Z_][\w.:-]*)%%/g;
const DIRECTIVE = /^#% (if|else|end)(?: (\w+))?\s*$/;

const lookup = (values, key) => key.split(".").reduce((node, part) => node?.[part], values);

const agentBranch = (values, expression) =>
  values.ci.branches.agent_prefixes.map((prefix) => `startsWith(${expression}, '${prefix}')`).join(" || ");

const resolve = (values, token) => {
  if (token.startsWith("json:")) return JSON.stringify(lookup(values, token.slice("json:".length)));
  if (token.startsWith("agent_branch:")) return agentBranch(values, token.slice("agent_branch:".length));
  const value = lookup(values, token);
  return Array.isArray(value) ? JSON.stringify(value) : value;
};

export const selectBlocks = (text, flags) => {
  const kept = [];
  const stack = [];
  for (const line of text.split("\n")) {
    const directive = line.match(DIRECTIVE);
    if (!directive) {
      if (stack.every(Boolean)) kept.push(line);
      continue;
    }
    const [, kind, flag] = directive;
    if (kind === "if") {
      if (!(flag in flags)) throw new Error(`unknown flag "${flag}"`);
      stack.push(flags[flag]);
    } else if (stack.length === 0) {
      throw new Error(`"#% ${kind}" without "#% if"`);
    } else if (kind === "else") {
      stack.push(!stack.pop());
    } else {
      stack.pop();
    }
  }
  if (stack.length > 0) throw new Error(`"#% if" without "#% end"`);
  return kept.join("\n");
};

const EMPTY_LINE = /^%%([a-zA-Z_][\w.:-]*)%%\n/gm;

export const fillTokens = (text, values) =>
  text.replace(EMPTY_LINE, (line, token) => (resolve(values, token) === "" ? "" : line)).replace(TOKEN, (whole, token) => {
    const value = resolve(values, token);
    if (value === undefined) throw new Error(`unknown token ${whole}`);
    return String(value);
  });

export const renderTemplate = (text, values, flags) => fillTokens(selectBlocks(text, flags), values);
