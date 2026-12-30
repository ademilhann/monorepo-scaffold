import { nearestGuide, possibleOf, usualOf } from "/setting-guide.mjs";
import { lineOf, placeAt } from "/yaml-place.mjs";

const KEY = "panel-key";
const VIEWS = ["overview", "commands", "settings", "file"];
const MARKS = { done: ["✓", "Done"], missing: ["✗", "To do"], optional: ["○", "Optional"] };
const PRODUCT = "Your product";
const LINK = /https?:\/\/[^\s<>"')]*[^\s<>"'),.;:]/g;
const LOCAL = /https?:\/\/(?:localhost|127\.0\.0\.1):\d+[^\s,;)"]*/;
const NEAR_END = 60;

const place = (id) => document.getElementById(id);

const h = (name, props = {}, ...children) => {
  const element = document.createElement(name);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    if (key.startsWith("on")) element.addEventListener(key.slice(2), value);
    else if (["value", "checked", "disabled", "open"].includes(key)) element[key] = value;
    else element.setAttribute(key, value === true ? "" : value);
  }
  element.append(...children.flat(2).filter((child) => child !== undefined && child !== false && child !== ""));
  return element;
};

const linked = (text) => {
  const parts = [];
  let end = 0;
  for (const match of text.matchAll(LINK)) {
    parts.push(text.slice(end, match.index), h("a", { href: match[0], target: "_blank", rel: "noreferrer noopener" }, match[0]));
    end = match.index + match[0].length;
  }
  return [...parts, text.slice(end)];
};

const takeKey = () => {
  const given = location.hash.slice(1);
  if (given && !given.startsWith("/")) {
    sessionStorage.setItem(KEY, given);
    history.replaceState(null, "", "#/overview");
  }
  return sessionStorage.getItem(KEY) ?? "";
};

const key = takeKey();
const state = { view: "overview", group: "", overview: undefined, factory: undefined, changes: {}, draft: undefined, talk: undefined, program: undefined, isLooking: false };

const call = async (name, body = {}) => {
  let response;
  try {
    response = await fetch(`/api/${name}`, { method: "POST", headers: { "Content-Type": "application/json", "X-Panel-Key": key }, body: JSON.stringify(body) });
  } catch {
    throw new Error("The panel is closed. Start it again with make panel.");
  }
  const answer = await response.json();
  if (!response.ok) throw Object.assign(new Error(answer.problem), { status: response.status });
  return answer;
};

const say = (text = "", isGood = false) => {
  const notice = place("notice");
  notice.textContent = text;
  notice.hidden = !text;
  notice.classList.toggle("good", isGood);
};

const attempt = async (work) => {
  try {
    return await work();
  } catch (error) {
    say(error.message);
    return undefined;
  }
};

const button = (label, onclick, { isMain = false, ...more } = {}) => h("button", { type: "button", class: isMain ? "button main" : "button", onclick: () => (say(), onclick()), ...more }, label);

const isTalking = () => Boolean(state.talk?.isRunning);

const isProgramRunning = () => Boolean(state.program?.isRunning);

const drawRunning = () => {
  const line = place("running");
  line.hidden = !isProgramRunning();
  if (!isProgramRunning()) return line.replaceChildren();
  const { program } = state;
  return line.replaceChildren(h("span", {}, "Your product is running."), program.address && h("a", { href: program.address, target: "_blank", rel: "noreferrer noopener" }, program.address), button("What it says", () => showPanel(program)), button("Stop it", () => attempt(() => call("stop", { id: program.id }))));
};

const lookAgain = async () => {
  if (state.isLooking) return;
  state.isLooking = true;
  if (!needsFactory()) draw();
  await attempt(async () => {
    state.overview = await call("overview");
    if (state.overview.program && !state.program) follow(state.overview.program, { isProgram: true });
    if (state.overview.talk && !state.talk) follow(state.overview.talk);
  });
  state.isLooking = false;
  place("name").textContent = state.overview?.name || "Factory panel";
  if (!needsFactory()) draw();
};

const hasOpenChanges = () => Object.keys(state.changes).length > 0 || state.draft !== undefined;

const needsFactory = () => ["settings", "file"].includes(state.view);

const readFactory = async () => {
  const factory = await call("factory");
  const isNew = state.factory && state.factory.version !== factory.version;
  if (isNew && hasOpenChanges()) return say("factory.yml was changed somewhere else. Your changes here are not saved; drop them to see the new file.");
  if (state.factory && !isNew) return undefined;
  state.factory = factory;
  if (needsFactory()) draw();
  return undefined;
};

const stepButton = (step) => {
  if (step.waitsFor.length > 0) return h("span", { class: "by quiet" }, `after "${step.waitsFor[0]}"`);
  if (step.needsTerminal && step.state !== "done") return h("span", { class: "by quiet" }, "in a terminal: ", h("code", {}, "make init-doctor"));
  const isOpen = step.state === "missing";
  const label = isOpen ? "Set up" : step.group === PRODUCT && step.id !== "create" ? "Change" : "Open";
  return button(label, () => start({ what: "step", step: step.id }), { isMain: isOpen, disabled: isTalking(), "aria-label": `${label}: ${step.title}` });
};

const stepLine = (step) => {
  const [sign, spoken] = MARKS[step.state];
  return h("li", {}, h("span", { class: `mark ${step.state}`, role: "img", "aria-label": spoken }, sign), h("span", { class: "title" }, step.title), h("span", { class: "note" }, step.note), stepButton(step));
};

const groupsOf = (steps) => Map.groupBy(steps, ({ group }) => group);

const stepLists = (steps) => [...groupsOf(steps)].map(([group, members]) => h("section", { class: "group" }, h("h2", {}, group), h("ul", { class: "steps" }, members.map(stepLine))));

const meter = ({ done, total }) => {
  const bar = h("span");
  bar.style.width = `${total === 0 ? 0 : (done / total) * 100}%`;
  return h("div", { class: "meter", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": total, "aria-valuenow": done, "aria-label": "Set up" }, bar);
};

const answerLine = ({ title, state: isAnswered, note }) =>
  h("li", {}, h("span", { class: `mark ${isAnswered === "done" ? "done" : "optional"}`, role: "img", "aria-label": isAnswered === "done" ? "Answered" : "Open" }, isAnswered === "done" ? "✓" : "○"), h("span", { class: "title" }, title), h("span", { class: "note" }, note), h("span"));

const firstPage = ({ steps }) => {
  const questions = steps.filter(({ group }) => group === PRODUCT);
  const isBegun = questions.some(({ state: known }) => known === "done");
  return [
    h("h1", {}, "Set up your product"),
    h("p", { class: "quiet" }, "A few questions, and the projects, the pipeline and the agents are there. Every answer is saved at once, so you can go on later, here or with make init."),
    h("div", { class: "row" }, button(isBegun ? "Go on" : "Start", () => start({ what: "setup" }), { isMain: true, disabled: isTalking() }), button("Look again", lookAgain, { disabled: state.isLooking })),
    h("ul", { class: "steps" }, questions.map(answerLine)),
    ...stepLists(steps.filter(({ group }) => group !== PRODUCT)),
  ];
};

const openPart = ({ progress, files }) => {
  const left = progress.total - progress.done;
  const summary = left === 0 ? "Everything is set up." : `${progress.done} of ${progress.total} done.`;
  return files.length === 0 ? summary : `${summary} ${files.length} generated files do not match factory.yml; Apply everything repairs them.`;
};

const board = (overview) => [
  h("h1", {}, overview.name),
  meter(overview.progress),
  h("p", {}, openPart(overview)),
  h(
    "div",
    { class: "row" },
    button("Start your product", () => start({ what: "command", step: "dev" }), { disabled: isProgramRunning() }),
    button("Send my changes", () => start({ what: "command", step: "send" }), { disabled: isTalking() }),
    button("Add a project", () => start({ what: "projects" }), { disabled: isTalking() }),
    button("Apply everything", () => start({ what: "apply" }), { disabled: isTalking() }),
    button(state.isLooking ? "Looking…" : "Look again", lookAgain, { disabled: state.isLooking }),
  ),
  ...stepLists(overview.steps),
];

const overviewPage = () => {
  if (!state.overview) return [h("h1", {}, "Factory panel"), h("p", { class: "quiet" }, state.isLooking ? "Looking at what is there…" : "Nothing to show yet."), !state.isLooking && button("Look again", lookAgain)];
  return state.overview.isCreated ? board(state.overview) : firstPage(state.overview);
};

const commandLine = ({ id, title, about, isProgram }) =>
  h("li", {}, h("div", {}, h("h3", {}, title), h("p", { class: "quiet" }, about)), h("code", {}, `make ${id === "project" ? "<project>-<target>" : id}`), button("Start", () => start({ what: "command", step: id }), { disabled: isProgram ? isProgramRunning() : isTalking(), "aria-label": `Start: ${title}` }));

const commandsPage = () => {
  const heading = [h("h1", {}, "Commands"), h("p", { class: "quiet" }, "Everything the terminal can do, one button each. The name in small letters is what you would type there.")];
  if (!state.overview || (state.isLooking && !state.overview.isCreated)) return [...heading, h("p", { class: "quiet" }, "Looking at what is there…")];
  if (!state.overview.isCreated) return [...heading, ...notCreated()];
  return [...heading, ...[...groupsOf(state.overview.commands)].map(([group, commands]) => h("section", {}, h("h2", {}, group), h("ul", { class: "commands" }, commands.map(commandLine))))];
};

const isSame = (one, other) => JSON.stringify(one) === JSON.stringify(other);
const current = (field) => (field.id in state.changes ? state.changes[field.id] : field.value);
const isChanged = ({ id }) => id in state.changes;

const change = (field, value, wrap) => {
  if (isSame(value, field.value)) delete state.changes[field.id];
  else state.changes[field.id] = value;
  wrap()?.classList.toggle("changed", isChanged(field));
  drawSaving();
  drawCounts();
};

const numberFrom = (text) => (text.trim() === "" ? "" : Number(text));
const linesFrom = (text) => text.split("\n").map((line) => line.trim()).filter(Boolean);
const listFrom = (text) => text.split(/[\s,]+/).filter(Boolean);

const inputs = {
  text: (field, props, set) => h("input", { ...props, type: "text", value: current(field), placeholder: field.hint, autocomplete: "off", spellcheck: "false", oninput: ({ target }) => set(target.value.trim()) }),
  number: (field, props, set) => {
    const input = h("input", { ...props, type: "number", value: String(current(field)), min: field.least ?? 1, max: field.most, step: 1, oninput: ({ target }) => set(numberFrom(target.value)) });
    return field.unit ? h("div", { class: "measured" }, input, h("span", { class: "quiet" }, field.unit)) : input;
  },
  list: (field, props, set) => h("input", { ...props, type: "text", value: current(field).join(", "), autocomplete: "off", spellcheck: "false", oninput: ({ target }) => set(listFrom(target.value)) }),
  lines: (field, props, set) => {
    const area = h("textarea", { ...props, class: "lines-of-text", rows: Math.min(12, Math.max(3, current(field).length + 1)), spellcheck: "false", wrap: "off", oninput: ({ target }) => set(linesFrom(target.value)) });
    area.value = current(field).join("\n");
    return area;
  },
  switch: (field, props, set) => h("input", { ...props, type: "checkbox", checked: current(field), onchange: ({ target }) => set(target.checked) }),
  choice: (field, props, set) => {
    const select = h("select", { ...props, onchange: ({ target }) => set(target.value) }, field.options.map(({ value, label }) => h("option", { value }, label)));
    select.value = current(field);
    return select;
  },
};

const idOf = (field) => `field-${field.id}`;

const optionLine = ({ label, help }, input) => h("label", { class: "option" }, input, h("span", {}, label, help && h("small", {}, help)));

const factsOf = ({ possible, usually, path }) =>
  h("p", { class: "facts" }, possible && h("span", {}, h("b", {}, "Possible: "), possible), usually !== undefined && h("span", {}, h("b", {}, "Usually: "), usually || "empty"), path && h("code", {}, path));

const explanationOf = (field) => h("div", { class: "help", id: `${idOf(field)}-help` }, field.help && h("p", {}, field.help), factsOf(field.kind === "choices" ? { ...field, possible: undefined } : field));

const fieldClass = (field) => `field${isChanged(field) ? " changed" : ""}`;

const choicesField = (field) => {
  const toggle = (value, isOn) => {
    const chosen = new Set(current(field));
    if (isOn) chosen.add(value);
    else chosen.delete(value);
    const known = field.value.filter((one) => chosen.has(one));
    change(field, [...known, ...field.options.map((option) => option.value).filter((one) => chosen.has(one) && !known.includes(one))], () => wrap);
  };
  const wrap = h(
    "fieldset",
    { class: fieldClass(field), "aria-describedby": `${idOf(field)}-help` },
    h("legend", {}, field.label),
    explanationOf(field),
    field.options.map((option) => optionLine(option, h("input", { type: "checkbox", checked: current(field).includes(option.value), onchange: ({ target }) => toggle(option.value, target.checked) }))),
  );
  return wrap;
};

const openText = (path) => {
  state.wantedPlace = path;
  show("file");
};

const fixedField = (field) =>
  h(
    "div",
    { class: "field" },
    h("h3", {}, field.label),
    h("pre", { class: "known" }, field.value || "nothing yet"),
    explanationOf(field),
    h("p", { class: "where" }, field.where, " ", field.isInSteps && h("button", { type: "button", class: "link", onclick: () => show("overview") }, "Open the overview"), " ", h("button", { type: "button", class: "link", onclick: () => openText(field.path) }, "Show it in the text")),
  );

const oneField = (field) => {
  if (field.kind === "fixed") return fixedField(field);
  if (field.kind === "choices") return choicesField(field);
  const set = (value) => change(field, value, () => wrap);
  const input = inputs[field.kind](field, { id: idOf(field), "aria-describedby": `${idOf(field)}-help` }, set);
  const wrap =
    field.kind === "switch"
      ? h("div", { class: fieldClass(field) }, optionLine({ label: field.label }, input), explanationOf(field))
      : h("div", { class: fieldClass(field) }, h("label", { for: idOf(field) }, field.label), input, explanationOf(field));
  return wrap;
};

const formOf = (fields) => {
  const extra = fields.filter(({ isExtra }) => isExtra);
  return [
    ...fields.filter(({ isExtra }) => !isExtra).map(oneField),
    extra.length > 0 && h("details", { class: "extra", open: extra.some(isChanged) }, h("summary", {}, `More settings (${extra.length})`), h("p", { class: "quiet" }, "The usual values fit most products."), extra.map(oneField)),
  ];
};

const columnsOf = ({ table, fields }) => {
  const [first] = Map.groupBy(fields, ({ row }) => row.value).values();
  const isAlike = first.every(({ help }) => help === first[0].help);
  const told = isAlike ? first.slice(0, 1) : first;
  return h("dl", { class: "columns" }, told.map((field) => [h("dt", {}, isAlike && table.columns.length > 1 ? "In every column" : field.column), h("dd", {}, field.help, factsOf({ ...field, path: undefined }))]));
};

const cellOf = (field) => {
  const cell = h("td", { class: isChanged(field) ? "changed" : "" });
  cell.append(inputs[field.kind](field, { "aria-label": field.label }, (value) => change(field, value, () => cell)));
  return cell;
};

const tableOf = ({ table, fields }) => {
  const rows = Map.groupBy(fields, ({ row }) => row.value);
  return h(
    "div",
    { class: "wide" },
    h(
      "table",
      {},
      h("thead", {}, h("tr", {}, [table.rows, ...table.columns].map((title) => h("th", { scope: "col" }, title)))),
      h(
        "tbody",
        {},
        [...rows.values()].map((members) =>
          h("tr", {}, h("th", { scope: "row" }, members[0].row.label, members[0].row.help && h("small", {}, members[0].row.help)), table.columns.map((column) => cellOf(members.find((field) => field.column === column)))),
        ),
      ),
    ),
  );
};

const changesIn = ({ fields }) => fields.filter(isChanged).length;

const drawCounts = () => {
  for (const { id, ...group } of state.factory.groups) {
    const count = document.querySelector(`[data-group="${id}"] .count`);
    if (count) count.textContent = changesIn(group) || "";
  }
};

const dropChanges = () => {
  state.changes = {};
  state.draft = undefined;
  state.factory = undefined;
  say();
  draw();
  attempt(readFactory);
};

const savingBar = (label, wanted) =>
  h("div", { class: "saving", id: "saving" }, h("span", {}, label), h("div", { class: "row" }, button("Drop", dropChanges), button("Review and save", () => review(wanted()), { isMain: true })));

const drawSaving = () => {
  place("saving")?.remove();
  const count = Object.keys(state.changes).length;
  if (count > 0) place("main").append(savingBar(count === 1 ? "1 change" : `${count} changes`, () => ({ changes: state.changes })));
};

const brokenFile = ({ problems }) => [h("p", {}, "factory.yml has problems. Repair them first:"), h("ul", { class: "problems" }, problems.map((line) => h("li", {}, line)))];

const notCreated = () => [h("p", { class: "quiet" }, "There is nothing to change yet. Answer the first questions, then every setting is here."), button("Set up your product", () => show("overview"), { isMain: true })];

const settingsPage = () => {
  const { factory } = state;
  const heading = h("h1", {}, "Settings");
  if (!factory) return [heading, h("p", { class: "quiet" }, "Reading factory.yml…")];
  if (!factory.isCreated) return [heading, ...notCreated()];
  if (factory.problems.length > 0) return [heading, ...brokenFile(factory), button("Open factory.yml", () => show("file"), { isMain: true })];
  const group = factory.groups.find(({ id }) => id === state.group) ?? factory.groups[0];
  const choose = (id) => () => {
    state.group = id;
    draw();
    document.querySelector(`[data-group="${id}"]`)?.focus();
  };
  return [
    heading,
    h(
      "div",
      { class: "settings" },
      h("nav", { class: "groups", "aria-label": "Groups of settings" }, factory.groups.map(({ id, title, fields }) => h("button", { type: "button", "data-group": id, "aria-current": id === group.id ? "true" : undefined, onclick: choose(id) }, title, h("span", { class: "count" }, changesIn({ fields }) || "")))),
      h("div", { class: "form" }, h("header", {}, h("h2", {}, group.title), h("p", {}, group.help)), ...(group.table ? [columnsOf(group), tableOf(group)] : formOf(group.fields))),
    ),
  ];
};

const placeHelp = (path) => {
  const field = state.factory.groups.flatMap(({ fields }) => fields).find((candidate) => candidate.path === path);
  const guide = field ?? nearestGuide(path);
  if (!guide) return [h("p", { class: "quiet" }, "Click a line, and its explanation appears here.")];
  const { title = field?.label, about = field?.help } = guide;
  return [h("h2", {}, title), h("p", {}, about), factsOf(field ?? { possible: possibleOf(guide), usually: usualOf(guide), path: guide.path })];
};

const goTo = (area, path) => {
  const lines = area.value.split("\n");
  const at = lineOf(area.value, path);
  if (at < 0) return;
  const start = lines.slice(0, at).join("\n").length + (at > 0 ? 1 : 0);
  area.focus();
  area.setSelectionRange(start, start + lines[at].length);
  area.scrollTop = Math.max(0, (area.scrollHeight / lines.length) * (at - 4));
};

const filePage = () => {
  const { factory } = state;
  const heading = h("h1", {}, "factory.yml");
  if (!factory) return [heading, h("p", { class: "quiet" }, "Reading factory.yml…")];
  const write = ({ target }) => {
    state.draft = target.value === factory.text ? undefined : target.value;
    drawFileSaving();
  };
  const area = h("textarea", { class: "file", "aria-label": "Text of factory.yml", spellcheck: "false", wrap: "off", readonly: !factory.isCreated, oninput: write });
  area.value = state.draft ?? factory.text;
  const help = h("aside", { class: "place", "aria-label": "Explanation of this line", "aria-live": "polite" }, placeHelp(""));
  let shown = "";
  const explain = () => {
    const path = placeAt(area.value, area.value.slice(0, area.selectionStart).split("\n").length - 1);
    if (path !== shown) help.replaceChildren(...placeHelp(path));
    shown = path;
  };
  for (const moment of ["click", "keyup", "focus"]) area.addEventListener(moment, explain);
  if (state.wantedPlace) requestAnimationFrame(() => (goTo(area, state.wantedPlace), explain(), (state.wantedPlace = undefined)));
  return [
    heading,
    h("p", { class: "quiet" }, factory.isCreated ? "Every rule of the factory in one text. Click a line to read what it does. Nothing is saved before you have seen what changes." : "The file as it is. The first questions fill it in."),
    ...(factory.problems.length > 0 ? brokenFile(factory) : []),
    h("div", { class: "text" }, area, help),
  ];
};

const drawFileSaving = () => {
  place("saving")?.remove();
  if (state.draft !== undefined) place("main").append(savingBar("The text is changed", () => ({ text: state.draft })));
};

const FILE_KINDS = { change: "changes", create: "is new", remove: "goes away" };

const reviewContent = (preview, wanted, dialog) => {
  const close = () => dialog.close();
  const title = (text) => h("h2", { id: "review-title" }, text);
  if (preview.problems.length > 0) return [title("This does not work yet"), h("ul", { class: "problems" }, preview.problems.map((line) => h("li", {}, line))), h("div", { class: "row" }, button("Back", close, { isMain: true }))];
  if (preview.lines.length === 0) return [title("Nothing changes"), h("div", { class: "row" }, button("Back", close, { isMain: true }))];
  return [
    title("What changes"),
    h("pre", { class: "lines", tabindex: 0, "aria-label": "Lines of factory.yml" }, preview.lines.map(({ sign, text }) => h("div", { class: sign === "+" ? "added" : "removed" }, `${sign} ${text}`))),
    h("details", { open: preview.files.length <= 6 }, h("summary", {}, preview.files.length === 0 ? "No generated file changes" : `${preview.files.length} generated files follow`), h("ul", { class: "files" }, preview.files.map(({ kind, file }) => h("li", {}, h("code", {}, file), ` ${FILE_KINDS[kind]}`)))),
    h("p", { class: "quiet" }, "This writes into the folder on this computer. Nothing is sent."),
    h("div", { class: "row" }, button("Save", () => save(wanted, dialog), { isMain: true }), button("Back", close)),
  ];
};

const review = (wanted) =>
  attempt(async () => {
    const complete = { ...wanted, version: state.factory.version };
    const preview = await call("preview", complete);
    const dialog = place("review");
    dialog.replaceChildren(...reviewContent(preview, complete, dialog));
    dialog.showModal();
  });

const save = async (wanted, dialog) => {
  dialog.close();
  const saved = await attempt(() => call("save", wanted));
  if (!saved) return;
  state.changes = {};
  state.draft = undefined;
  state.factory = undefined;
  await attempt(readFactory);
  say("Saved on this computer. Send my changes, in the overview, brings it to everyone.", true);
  lookAgain();
};

const PAGES = { overview: overviewPage, commands: commandsPage, settings: settingsPage, file: filePage };

const draw = () => {
  for (const tab of document.querySelectorAll("[data-view]")) {
    if (tab.dataset.view === state.view) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  }
  drawRunning();
  place("main").replaceChildren(...PAGES[state.view]().filter(Boolean));
  if (state.view === "settings" && state.factory) drawSaving();
  if (state.view === "file") drawFileSaving();
};

const show = (view) => {
  if (state.view === "file" && view === "settings" && state.draft !== undefined) return say("Save or drop the changes of the text first.");
  if (state.view === "settings" && view === "file" && Object.keys(state.changes).length > 0) return say("Save or drop the changes of the settings first.");
  state.view = view;
  history.replaceState(null, "", `#/${view}`);
  say();
  draw();
  if (needsFactory()) attempt(readFactory);
  return undefined;
};

const questionInputs = {
  text: ({ fallback }) => h("input", { type: "text", name: "answer", value: fallback, autocomplete: "off", spellcheck: "false" }),
  secret: () => h("input", { type: "password", name: "answer", autocomplete: "off" }),
  one: ({ options, chosen }) => h("div", {}, options.map((option, index) => optionLine(option, h("input", { type: "radio", name: "answer", value: String(index), checked: option.value === chosen })))),
  many: ({ options, chosen }) => h("div", {}, options.map((option, index) => optionLine(option, h("input", { type: "checkbox", name: "answer", value: String(index), checked: chosen.includes(option.value) })))),
};

const answerIn = (form, { type, options }) => {
  const given = new FormData(form).getAll("answer");
  if (type === "many") return given.map((index) => options[index].value);
  if (type === "one") return options[given[0]]?.value;
  return given[0];
};

const isYesNo = ({ options = [] }) => options.length === 2 && options.every(({ value }) => typeof value === "boolean");

const withGiven = (asked, given) => (asked.problem ? { ...asked, fallback: given, chosen: given } : asked);

const questionForm = (asked, talk) => {
  const reply = (body) => {
    talk.given = body.value;
    for (const control of form.querySelectorAll("input, button")) control.disabled = true;
    attempt(() => call("answer", { id: talk.id, question: asked.id, ...body }));
  };
  const submit = (event) => {
    event.preventDefault();
    const value = answerIn(form, asked);
    if (value !== undefined) reply({ value });
  };
  const help = asked.help && h("p", { class: "quiet", id: "question-help" }, linked(asked.help));
  const problem = asked.problem && h("p", { class: "problem", role: "alert" }, asked.problem);
  const isField = asked.type === "text" || asked.type === "secret";
  const control = isYesNo(asked)
    ? h("div", { class: "row" }, asked.options.map(({ value, label }) => button(label, () => reply({ value }), { isMain: value === asked.chosen })))
    : questionInputs[asked.type](asked);
  if (isField) control.setAttribute("aria-label", asked.question);
  const form = h("form", { onsubmit: submit }, h("fieldset", { class: "field", "aria-describedby": help ? "question-help" : undefined }, h("legend", {}, asked.question), help, control, problem), !isYesNo(asked) && h("div", { class: "row" }, h("button", { class: "button main", type: "submit" }, "Go on")));
  return form;
};

const eventLine = (event) => {
  if (event.kind === "section") return h("h3", {}, event.text);
  if (event.kind === "answered") return h("p", { class: "answered" }, h("span", {}, event.question), h("span", {}, event.answer));
  if (event.kind === "done") return h("p", { class: "said" }, `✓ ${event.text}`);
  if (event.kind === "output") return h("p", { class: "output" }, linked(event.text));
  if (event.kind === "end") return event.text || !event.isDone ? h("p", { class: `end${event.isDone ? "" : " failed"}`, role: "status" }, linked(event.text || "It did not finish.")) : h("p", { class: "end", role: "status" }, "Done.");
  return event.text.trim() ? h("p", { class: "said" }, linked(event.text.replace(/^ {2}/gm, "").trim())) : undefined;
};

const panelOf = (talk) => (talk.isProgram ? "program" : "talk");

const hidePane = () => {
  state.shown = undefined;
  place("talk").hidden = true;
  draw();
};

const drawTalkHead = (talk) => {
  if (state.shown !== talk) return;
  const stop = talk.isRunning && button("Stop", () => attempt(() => call("stop", { id: talk.id })));
  const close = (talk.isProgram || !talk.isRunning) && button(talk.isRunning ? "Hide" : "Close", hidePane);
  place("talk").querySelector("header").replaceChildren(...[h("h2", {}, talk.title), h("div", { class: "row" }, stop, close)].filter(Boolean));
};

const showPanel = (talk) => {
  state.shown = talk;
  const pane = place("talk");
  pane.replaceChildren(h("header"), talk.log);
  pane.hidden = false;
  drawTalkHead(talk);
  talk.log.scrollTop = talk.log.scrollHeight;
  draw();
};

const noticeAddress = (talk, text = "") => {
  const [address] = talk.isProgram && !talk.address ? (text.match(LOCAL) ?? []) : [];
  if (!address) return;
  talk.address = address;
  drawRunning();
};

const tell = (talk, answer) => {
  const { log } = talk;
  const isAtEnd = log.scrollHeight - log.scrollTop - log.clientHeight < NEAR_END;
  log.querySelector("form")?.remove();
  log.querySelector(".working")?.remove();
  for (const event of answer.events) {
    if (event.kind === "question") talk.asked = event;
    if (event.kind === "output") noticeAddress(talk, event.text);
    const line = event.kind !== "question" && eventLine(event);
    if (line) log.append(line);
  }
  if (answer.isRunning && answer.events.some(({ kind }) => kind === "section")) lookAgain();
  const isAsking = answer.isRunning && answer.question && talk.asked?.id === answer.question;
  if (isAsking) log.append(questionForm(withGiven(talk.asked, talk.given), talk));
  else if (answer.isRunning) log.append(h("p", { class: "working", role: "status" }, talk.isProgram ? "Running…" : "Working…"));
  if (isAsking || isAtEnd) log.scrollTop = log.scrollHeight;
  if (!isAsking) return;
  const first = log.querySelector("form :is(input:checked, input, .button.main)");
  first?.focus();
  if (first?.type === "text") first.select();
};

const listen = async (talk) => {
  let after = 0;
  while (state[panelOf(talk)] === talk) {
    const answer = await call("read", { id: talk.id, after });
    if (state[panelOf(talk)] !== talk) return;
    after += answer.events.length;
    talk.isRunning = answer.isRunning;
    if (answer.events.length > 0 || !answer.isRunning) tell(talk, answer);
    if (!answer.isRunning) return;
  }
};

const follow = async ({ id, title }, { isProgram = false } = {}) => {
  const talk = { id, title, isProgram, isRunning: true, log: h("div", { class: "log" }) };
  state[panelOf(talk)] = talk;
  showPanel(talk);
  await attempt(() => listen(talk));
  talk.isRunning = false;
  drawTalkHead(talk);
  await attempt(readFactory);
  lookAgain();
};

const start = (wanted) =>
  attempt(async () => {
    const { id, title } = await call("start", wanted);
    follow({ id, title }, { isProgram: wanted.step === "dev" });
  });

const begin = () => {
  for (const tab of document.querySelectorAll("[data-view]")) tab.addEventListener("click", () => show(tab.dataset.view));
  if (!key) return place("main").replaceChildren(h("h1", {}, "Open the address from the terminal"), h("p", { class: "quiet" }, "make panel prints an address that ends with a key. Without the key the panel stays closed."));
  const wanted = location.hash.slice(2);
  show(VIEWS.includes(wanted) ? wanted : "overview");
  lookAgain();
  place("review").addEventListener("close", () => place("review").replaceChildren());
  window.addEventListener("focus", () => needsFactory() && attempt(readFactory));
  window.addEventListener("beforeunload", (event) => hasOpenChanges() && event.preventDefault());
  return undefined;
};

begin();
