import { answerSteps } from "./steps/answers.mjs";
import { finishSteps } from "./steps/finish.mjs";
import { hostSteps } from "./steps/host.mjs";
import { machineSteps } from "./steps/machine.mjs";
import { mobileSteps } from "./steps/mobile.mjs";
import { placeSteps } from "./steps/places.mjs";

const SOURCES = [answerSteps, machineSteps, hostSteps, placeSteps, mobileSteps, finishSteps];

export const stepsOf = (facts) => {
  const steps = SOURCES.flatMap((source) => source(facts)).map(({ status, ...step }) => ({ needs: [], ...step, ...status() }));
  const open = new Map(steps.filter(({ state }) => state === "missing").map((step) => [step.id, step]));
  return steps.map((step) => ({ ...step, blockedBy: step.state === "done" ? [] : step.needs.map((id) => open.get(id)).filter(Boolean) }));
};

export const progressOf = (steps) => {
  const counted = steps.filter(({ state }) => state !== "optional");
  return { done: counted.filter(({ state }) => state === "done").length, total: counted.length };
};

export const automaticOf = (steps, tried) => steps.find(({ id, state, blockedBy, isAutomatic }) => isAutomatic && state === "missing" && blockedBy.length === 0 && !tried.has(id));

export const nextOf = (steps, skipped = new Set()) =>
  steps.find(({ id, state, blockedBy }) => state === "missing" && blockedBy.length === 0 && !skipped.has(id));
