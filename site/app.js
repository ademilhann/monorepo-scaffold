import { releaseOf } from "./release.js";

const STEP = 850;
const page = document.documentElement;
const find = (selector) => document.querySelector(selector);
const stages = find(".stages");
const outcome = find(".outcome");
const again = find("[data-again]");
const starters = [...document.querySelectorAll("[data-release]")];
const isStill = matchMedia("(prefers-reduced-motion: reduce)");

const pause = () => new Promise((resolve) => setTimeout(resolve, isStill.matches ? 0 : STEP));
const riseTo = (height) => page.style.setProperty("--sun", height);

const showStage = ({ text, isBad }) => {
  const line = document.createElement("li");
  line.textContent = text;
  line.classList.toggle("bad", Boolean(isBad));
  stages.append(line);
};

const showButtons = ({ start, restart }) => {
  for (const button of starters) button.hidden = !start;
  again.hidden = !restart;
};

const reset = () => {
  stages.replaceChildren();
  stages.hidden = true;
  find(".summary").hidden = false;
  outcome.textContent = "";
  page.dataset.time = "night";
  riseTo(0);
  showButtons({ start: true, restart: false });
  starters[0].focus();
};

const play = async (kind) => {
  const release = releaseOf(kind);
  showButtons({ start: false, restart: false });
  find(".summary").hidden = true;
  stages.hidden = false;
  for (const stage of release.stages) {
    showStage(stage);
    riseTo(stage.sun);
    await pause();
  }
  page.dataset.time = release.time;
  outcome.textContent = release.outcome;
  showButtons({ start: false, restart: true });
  again.focus({ preventScroll: true });
};

for (const button of starters) button.addEventListener("click", () => play(button.dataset.release));
again.addEventListener("click", reset);

find(".copy").addEventListener("click", async ({ currentTarget }) => {
  await navigator.clipboard.writeText(find(".terminal code").textContent);
  currentTarget.textContent = "Copied";
});
