import { found } from "./search.js";

const page = document.documentElement;
const root = new URL(page.dataset.root, location.href);
const find = (selector) => document.querySelector(selector);
const all = (selector) => [...document.querySelectorAll(selector)];
const drawings = all(".mermaid").map((place) => ({ place, source: place.textContent }));

const timeNow = () => page.dataset.time;
const showTime = (time) => {
  page.dataset.time = time;
  find(".time").textContent = time === "night" ? "Day" : "Night";
};
const storedTime = () => {
  try {
    return localStorage.getItem("time");
  } catch {
    return null;
  }
};
const storeTime = (time) => {
  try {
    localStorage.setItem("time", time);
  } catch {
    return;
  }
};

const isNarrow = matchMedia("(max-width: 56rem)");
const fitted = (source) => (isNarrow.matches ? source.replace("flowchart LR", "flowchart TB") : source);
const colour = (name) => getComputedStyle(page).getPropertyValue(name).trim();

const draw = async () => {
  if (drawings.length === 0) return;
  const { default: mermaid } = await import(new URL("mermaid/mermaid.esm.min.mjs", root));
  await document.fonts.load("500 16px Gabarito");
  mermaid.initialize({
    startOnLoad: false,
    theme: "base",
    themeVariables: {
      fontFamily: "Gabarito, sans-serif",
      fontSize: "16px",
      background: colour("--plate"),
      primaryColor: colour("--raised"),
      primaryTextColor: colour("--ink"),
      primaryBorderColor: colour("--line"),
      lineColor: colour("--quiet"),
      textColor: colour("--ink"),
      edgeLabelBackground: colour("--plate"),
      actorBkg: colour("--raised"),
      actorTextColor: colour("--ink"),
      actorBorder: colour("--quiet"),
      actorLineColor: colour("--line"),
      signalColor: colour("--quiet"),
      signalTextColor: colour("--ink"),
    },
    flowchart: { curve: "basis", nodeSpacing: 28, rankSpacing: 36, padding: 14, subGraphTitleMargin: { top: 6, bottom: 22 } },
  });
  for (const { place, source } of drawings) {
    place.removeAttribute("data-processed");
    place.textContent = fitted(source);
  }
  await mermaid.run({ nodes: drawings.map(({ place }) => place) });
};

const chooseTime = (time) => {
  showTime(time);
  storeTime(time);
  draw();
};

const large = find("dialog.large");
const enlarge = (figure) => {
  const drawing = figure.querySelector("svg").cloneNode(true);
  const { width } = drawing.viewBox.baseVal;
  drawing.style.maxWidth = "none";
  drawing.style.width = `${Math.max(width, Math.min(innerWidth * 0.9, width * 1.6))}px`;
  large.querySelector("div").replaceChildren(drawing);
  large.showModal();
};

const search = find("dialog.search");
const field = search.querySelector("input");
const results = search.querySelector("ol");
let parts = null;

const lineFor = ({ address, title, section, heading, excerpt }) => {
  const line = document.createElement("li");
  const link = document.createElement("a");
  link.href = new URL(`doc/${address}`, root);
  for (const [name, text] of [["strong", heading ? `${title}: ${heading}` : title], ["span", excerpt], ["small", section]]) {
    const part = document.createElement(name);
    part.textContent = text;
    link.append(part);
  }
  line.append(link);
  return line;
};

const showResults = () => {
  const matches = found(parts ?? [], field.value);
  results.replaceChildren(...matches.map(lineFor));
  const isEmpty = field.value.trim() !== "" && matches.length === 0;
  search.querySelector(".hint").textContent = isEmpty ? "Nothing has all of these words. Try fewer." : "";
};

const openSearch = async () => {
  search.showModal();
  field.select();
  parts ??= await (await fetch(new URL("doc/search.json", root))).json();
  showResults();
};

const moveIn = (step) => {
  const links = [field, ...results.querySelectorAll("a")];
  const at = links.indexOf(document.activeElement);
  links[(at + step + links.length) % links.length].focus();
};

const riseWithReading = () => {
  const way = page.scrollHeight - innerHeight;
  page.style.setProperty("--read", way > 0 ? Math.min(1, scrollY / way) : 1);
};

const followOutline = () => {
  const links = all(".outline a");
  const sections = links.map((link) => document.getElementById(decodeURIComponent(link.hash.slice(1))));
  const current = sections.findLastIndex((section) => section.getBoundingClientRect().top < innerHeight / 3);
  links.forEach((link, index) => link.toggleAttribute("data-here", index === current));
};

const toggleMenu = (isOpen) => {
  document.body.toggleAttribute("data-menu", isOpen);
  find(".menu-button").setAttribute("aria-expanded", String(isOpen));
};

showTime(storedTime() ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "night" : "day"));
draw();
riseWithReading();
followOutline();
find('.menu [aria-current="page"]')?.scrollIntoView({ block: "center" });

isNarrow.addEventListener("change", draw);
addEventListener("scroll", () => requestAnimationFrame(() => (riseWithReading(), followOutline())), { passive: true });
find(".time").addEventListener("click", () => chooseTime(timeNow() === "night" ? "day" : "night"));
find(".search-button").addEventListener("click", openSearch);
find(".menu-button").addEventListener("click", () => toggleMenu(!document.body.hasAttribute("data-menu")));
field.addEventListener("input", showResults);
large.querySelector("button").addEventListener("click", () => large.close());
for (const dialog of [search, large]) dialog.addEventListener("click", ({ target }) => target === dialog && dialog.close());
results.addEventListener("click", () => search.close());
search.addEventListener("keydown", (event) => {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (step) {
    event.preventDefault();
    moveIn(step);
  }
  if (event.key === "Enter" && event.target === field) results.querySelector("a")?.click();
});
addEventListener("keydown", (event) => {
  const isTyping = event.target.matches?.("input, textarea");
  const isShortcut = event.key === "/" || (event.key === "k" && (event.metaKey || event.ctrlKey));
  if (event.key === "Escape") toggleMenu(false);
  if (!isShortcut || isTyping) return;
  event.preventDefault();
  openSearch();
});
for (const button of all(".enlarge")) button.addEventListener("click", () => enlarge(button.closest("figure")));
for (const button of all(".code .copy")) {
  button.addEventListener("click", async () => {
    await navigator.clipboard.writeText(button.closest(".code").querySelector("code").textContent);
    button.textContent = "Copied";
  });
}
