import { fork } from "node:child_process";
import path from "node:path";
import { inOwnGroup, stopGroup } from "./system.mjs";

const TALK = path.resolve(import.meta.dirname, "../bin/talk.mjs");
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;
const MOST_EVENTS = 5000;
const LEFT_OVER = 2000;

export class Busy extends Error {}

const linesFrom = (stream, tell) => {
  let rest = "";
  stream.setEncoding("utf8");
  stream.on("data", (chunk) => {
    const lines = (rest + chunk).replace(ANSI, "").split(/\r\n|\n|\r/);
    rest = lines.pop();
    for (const line of lines) tell(line);
  });
  stream.on("end", () => rest && tell(rest));
};

const stop = (child, signal) => {
  try {
    stopGroup(child.pid, signal);
  } catch {
    child.kill(signal);
  }
};

const openTalk = (root, id, { what, title, step = "" }, script) => {
  const events = [];
  const waiting = new Set();
  const child = fork(script, [what, step], { cwd: root, ...inOwnGroup, stdio: ["ignore", "pipe", "pipe", "ipc"], env: { ...process.env, NO_COLOR: "1" } });
  const talk = { id, title, events, isRunning: true, question: 0 };

  const wake = () => {
    for (const resolve of waiting) resolve();
    waiting.clear();
  };
  const add = (event) => {
    if (event.kind === "question") talk.question = event.id;
    if (event.kind === "answered" && event.id) talk.question = 0;
    if (events.length < MOST_EVENTS || event.kind !== "output") events.push(event);
    wake();
  };
  const end = (event) => {
    if (!talk.isRunning) return;
    talk.isRunning = false;
    talk.question = 0;
    add({ kind: "end", ...event });
  };

  child.on("message", (event) => (event.kind === "end" ? (talk.result = event) : add(event)));
  child.on("error", (error) => end({ isDone: false, text: error.message }));
  child.on("close", () => end(talk.result ?? { isDone: false, text: talk.isStopped ? "Stopped." : "It ended before it was finished." }));
  linesFrom(child.stdout, (text) => add({ kind: "output", text }));
  linesFrom(child.stderr, (text) => add({ kind: "output", text }));

  return {
    talk,
    answer: (question, value) => {
      if (!talk.isRunning || question !== talk.question) throw new Busy("This question is answered already.");
      child.send({ question, value });
    },
    stop: () => {
      if (!talk.isRunning) return;
      talk.isStopped = true;
      stop(child, "SIGTERM");
      setTimeout(() => talk.isRunning && stop(child, "SIGKILL"), LEFT_OVER).unref();
    },
    wait: (after, time) =>
      new Promise((resolve) => {
        if (events.length > after || !talk.isRunning) return resolve();
        const timer = setTimeout(done, time);
        function done() {
          clearTimeout(timer);
          waiting.delete(done);
          resolve();
        }
        waiting.add(done);
        return undefined;
      }),
  };
};

export const createTalks = (root, script = TALK, firstLetter = "t") => {
  let current;
  let count = 0;
  const known = (id) => {
    if (current?.talk.id !== id) throw new Error("This conversation is over.");
    return current;
  };
  return {
    start: (wanted) => {
      if (current?.talk.isRunning) throw new Busy(`"${current.talk.title}" is still open. Finish or stop it first.`);
      current = openTalk(root, `${firstLetter}${(count += 1)}`, wanted, script);
      return current.talk.id;
    },
    isRunning: () => Boolean(current?.talk.isRunning),
    current: () => current?.talk.isRunning && { id: current.talk.id, title: current.talk.title },
    answer: (id, question, value) => known(id).answer(question, value),
    stop: (id) => known(id).stop(),
    stopAll: () => current?.stop(),
    read: async (id, after, time) => {
      const { talk, wait } = known(id);
      await wait(after, time);
      return { title: talk.title, events: talk.events.slice(after), isRunning: talk.isRunning, question: talk.question };
    },
  };
};
