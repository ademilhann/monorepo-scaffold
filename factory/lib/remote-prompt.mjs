import { paintWith } from "./terminal.mjs";

const WIDTH = 88;
const MASK = "••••••";
const YES_NO = [
  { value: true, label: "Yes" },
  { value: false, label: "No" },
];

const labelOf = (options, value) => {
  const { short, label } = options.find((option) => option.value === value) ?? {};
  return short ?? label ?? String(value);
};

export const createRemotePrompt = ({ send, receive }) => {
  let asked = 0;
  const event = (kind) => (text = "") => send({ kind, text });

  const inquire = async (question, { type, spoken, accepts, check = () => "", ...details }) => {
    const id = (asked += 1);
    let problem = "";
    for (;;) {
      send({ kind: "question", id, type, question, problem, ...details });
      const { value } = await receive(id);
      problem = accepts(value) ? check(value) : "This answer does not fit the question.";
      if (problem) continue;
      send({ kind: "answered", id, question, answer: spoken(value) });
      return value;
    }
  };

  const text = async (question, { type, fallback = "", check, help = "", spoken }) => {
    const trimmed = (work) => (typed) => work(typed.trim());
    const typed = await inquire(question, { type, fallback, help, spoken: trimmed(spoken), accepts: (value) => typeof value === "string", check: check && trimmed(check) });
    return typed.trim();
  };

  const isOffered = (options) => (value) => options.some((option) => option.value === value);

  const chooseOne = (question, options, chosen, { help = "" } = {}) =>
    inquire(question, { type: "one", options, chosen, help, accepts: isOffered(options), spoken: (value) => labelOf(options, value) });

  return {
    isInteractive: true,
    isTerminal: false,
    paint: paintWith(false),
    width: () => WIDTH,
    say: event("text"),
    tell: event("text"),
    section: event("section"),
    done: event("done"),
    answered: (question, answer) => send({ kind: "answered", question, answer }),
    ask: (question, options = {}) => text(question, { ...options, type: "text", spoken: (value) => value || "empty" }),
    secret: (question, options = {}) => text(question, { ...options, fallback: "", type: "secret", spoken: (value) => (value ? MASK : "empty") }),
    chooseOne,
    chooseMany: (question, options, chosen = [], { help = "" } = {}) =>
      inquire(question, {
        type: "many",
        options,
        chosen,
        help,
        accepts: (values) => Array.isArray(values) && values.every(isOffered(options)),
        spoken: (values) => options.filter(({ value }) => values.includes(value)).map(({ value }) => labelOf(options, value)).join(", ") || "none",
      }).then((values) => options.map(({ value }) => value).filter((value) => values.includes(value))),
    confirm: (question, fallback = true, { help = "" } = {}) => chooseOne(question, YES_NO, fallback, { help }),
    pause: async () => {},
    close: () => {},
  };
};
