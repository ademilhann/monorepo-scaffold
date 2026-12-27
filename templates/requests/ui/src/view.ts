import type { Card, Folder, Message, Metrics, News, NoticeKind, Page, Place, Status, Step } from "@/model";

export const LET_AGENT_DECIDE = "I don't know, you decide";
export const KEEP_TALKING = "No, let's go on";

const STATUS_TEXT: Record<Status, string> = {
  asking: "Asking",
  summary: "Summary waits for your approval",
  building: "Building",
  result: "Result waits for your approval",
  review: "In the final check",
  live: "Live",
  reverted: "Taken back",
  stopped: "Stopped",
  closed: "Closed",
};

const STATIONS: { status: Status; label: string }[] = [
  { status: "asking", label: "Request" },
  { status: "summary", label: "Summary" },
  { status: "building", label: "Build" },
  { status: "result", label: "Result" },
  { status: "review", label: "Check" },
  { status: "live", label: "Live" },
];

const WRITABLE: Status[] = ["asking", "summary", "result"];
const CLOSABLE: Status[] = ["asking", "summary", "building", "result", "stopped"];
const ENDED: Status[] = ["live", "reverted", "closed"];

const PLACEHOLDER: Partial<Record<Status, string>> = {
  asking: "Write it in your own words",
  summary: "Write what should be different",
  result: "Write what you would like changed",
};

const WORKING_TEXT: Partial<Record<Status, string>> = {
  asking: "Looking at the application and preparing an answer",
  building: "The build is running. You can close this page, the work goes on.",
  review: "Waiting for the final check. Once approved it goes live by itself.",
};

export type Tone = "yours" | "running" | "done" | "off";

const waitsForOwner = (card: Card) => card.status === "summary" || card.status === "result" || (card.status === "asking" && card.waiting);
const waitsForApproval = (card: Card) => card.status === "review" && Boolean(card.prUrl);

export const waitsForMe = (card: Card) => waitsForApproval(card) || (card.mine && (waitsForOwner(card) || card.status === "stopped"));

export function toneOf(card: Card): Tone {
  if (waitsForMe(card)) {
    return "yours";
  }
  if (card.status === "stopped") {
    return "off";
  }
  if (card.status === "live") {
    return "done";
  }
  return ENDED.includes(card.status) ? "off" : "running";
}

export function statusText(card: Card): string {
  if (waitsForApproval(card)) {
    return "Pull request waits for your approval";
  }
  if (waitsForOwner(card) && !card.mine) {
    return "Waiting for its owner";
  }
  return card.status === "asking" && card.waiting ? "Waiting for your answer" : STATUS_TEXT[card.status];
}

export interface Station {
  label: string;
  state: "passed" | "here" | "ahead" | "halted";
}

export function stationsOf(status: Status, endedIn?: Status): Station[] | null {
  const isHalted = Boolean(endedIn) && status !== "live";
  const here = STATIONS.findIndex((station) => station.status === (isHalted ? endedIn : status));
  if (here < 0) {
    return null;
  }
  return STATIONS.map(({ label }, index) => ({
    label,
    state: index < here || status === "live" ? "passed" : index === here ? (isHalted ? "halted" : "here") : "ahead",
  }));
}

export interface Conversation {
  messages: Message[];
  openMessage: Message | null;
  foldedIds: Set<number>;
  canWrite: boolean;
  canClose: boolean;
  placeholder: string;
  workingText: string | null;
}

const isSheet = (message: Message) => message.kind === "summary" || message.kind === "result";

const isOpen = (page: Page, message: Message) => {
  switch (message.kind) {
    case "question":
    case "closing":
      return page.status === "asking" && page.waiting;
    case "summary":
      return page.status === "summary";
    case "result":
      return page.status === "result";
    default:
      return false;
  }
};

export function conversationOf(page: Page): Conversation {
  const asked = page.messages.findLast((message) => message.author === "agent" && message.kind !== "text" && message.kind !== "progress");
  const isWorking = page.status === "review" || page.working;
  return {
    messages: page.messages,
    openMessage: asked && isOpen(page, asked) ? asked : null,
    foldedIds: new Set(page.messages.filter(isSheet).slice(0, page.status === "live" ? undefined : -1).map((message) => message.id)),
    canWrite: WRITABLE.includes(page.status),
    canClose: CLOSABLE.includes(page.status),
    placeholder: PLACEHOLDER[page.status] ?? "",
    workingText: isWorking ? (WORKING_TEXT[page.status] ?? null) : null,
  };
}

export const canContinue = (page: Page) => page.mine && ENDED.includes(page.status);

export const isResult = (message: Message): message is Message & { kind: "result" } => message.kind === "result";

export function groupsOf(cards: Card[]): { title: string; cards: Card[] }[] {
  const yours = cards.filter((card) => toneOf(card) === "yours");
  const running = cards.filter((card) => toneOf(card) === "running");
  const ended = cards.filter((card) => ["done", "off"].includes(toneOf(card)));
  return [
    { title: "Waiting for you", cards: yours },
    { title: "In progress", cards: running },
    { title: "Done", cards: ended },
  ].filter((group) => group.cards.length > 0);
}

export type Shelf = { kind: "all" } | { kind: "archive" } | { kind: "folder"; id: number };

const FOLDER_PATH = /^\/folder\/(\d+)$/;
const ARCHIVE_PATH = "/archive";

export function shelfAt(path: string): Shelf | null {
  if (path === ARCHIVE_PATH) {
    return { kind: "archive" };
  }
  const id = FOLDER_PATH.exec(path)?.[1];
  if (id) {
    return { kind: "folder", id: Number(id) };
  }
  return path === "/" ? { kind: "all" } : null;
}

export function pathOf(shelf: Shelf): string {
  switch (shelf.kind) {
    case "archive":
      return ARCHIVE_PATH;
    case "folder":
      return `/folder/${shelf.id}`;
    default:
      return "/";
  }
}

export const isSameShelf = (one: Shelf, other: Shelf) => pathOf(one) === pathOf(other);

export const shelvesOf = (folders: Folder[]): { shelf: Shelf; name: string }[] => [
  { shelf: { kind: "all" }, name: "All" },
  ...folders.map(({ id, name }) => ({ shelf: { kind: "folder" as const, id }, name })),
  { shelf: { kind: "archive" }, name: "Archive" },
];

export function cardsOn(shelf: Shelf, cards: Card[]): Card[] {
  switch (shelf.kind) {
    case "archive":
      return cards.filter((card) => card.archived);
    case "folder":
      return cards.filter((card) => !card.archived && card.folderId === shelf.id);
    default:
      return cards.filter((card) => !card.archived);
  }
}

export function placeOn(shelf: Shelf, { folderId }: Place): Place {
  switch (shelf.kind) {
    case "archive":
      return { folderId, archived: true };
    case "folder":
      return { folderId: shelf.id, archived: false };
    default:
      return { folderId: 0, archived: false };
  }
}

export function movesOf(card: Card, folders: Folder[]): { label: string; place: Place }[] {
  const others = folders.filter(({ id }) => card.archived || id !== card.folderId);
  const moves = others.map(({ id, name }) => ({ label: name, place: { folderId: id, archived: false } }));
  if (card.archived) {
    return [{ label: "Take out of the archive", place: { folderId: card.folderId, archived: false } }, ...moves];
  }
  if (card.folderId !== 0) {
    moves.push({ label: "Take out of the folder", place: { folderId: 0, archived: false } });
  }
  return [...moves, { label: "Archive it", place: { folderId: card.folderId, archived: true } }];
}

const EMPTY_TEXT: Record<Shelf["kind"], string> = {
  all: "No requests here.",
  archive: "No requests in the archive.",
  folder: "This folder is empty. Drag a request onto the name of the folder, or move it with the three dots in its row.",
};

export const emptyText = (shelf: Shelf) => EMPTY_TEXT[shelf.kind];

const STEP_TEXT: Record<Step["kind"], string> = {
  prepare: "Preparing the workshop",
  read: "Reading what exists",
  search: "Looking for the right places",
  write: "Writing the change",
  check: "Running the checks",
  command: "Running a command",
  review: "A second pair of eyes reviews the change",
  note: "Its own note",
};

export const stepText = (step: Step) => STEP_TEXT[step.kind];

export const joinedSteps = (steps: Step[]): Step[] =>
  steps.filter((step, index) => {
    const next = steps[index + 1];
    return !next || step.kind !== next.kind || step.detail !== next.detail;
  });

const PLAIN_LANGUAGE = "en";
const CLOCK = new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit" });

export const clockOf = (moment: string) => CLOCK.format(new Date(moment));

const DAY = new Intl.DateTimeFormat("en", { day: "numeric", month: "long" });
const DOLLARS = new Intl.NumberFormat("en", { style: "currency", currency: "USD" });

export const dayOf = (moment: string) => DAY.format(new Date(moment));
export const dollars = (cents: number) => DOLLARS.format(cents / 100);

const APP_NAME = "MS Requests";
const WHOLE = 100;
const MINUTES_PER_HOUR = 60;
const SECONDS_PER_MINUTE = 60;
const MILLISECONDS = 1000;

export function duration(minutes: number): string {
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  const rest = minutes % MINUTES_PER_HOUR;
  if (hours === 0) {
    return `${rest} min`;
  }
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

export interface Figure {
  label: string;
  value: string;
}

export const durationOf = (seconds: number) => duration(Math.max(1, Math.round(seconds / SECONDS_PER_MINUTE)));

export function stampOf(moment: string, now: Date): string {
  const day = dayOf(moment);
  return day === dayOf(now.toISOString()) ? clockOf(moment) : `${day} ${clockOf(moment)}`;
}

export function buildNoteOf(page: Page, now: Date): string | null {
  if (!page.usualBuildSeconds) {
    return null;
  }
  const usual = `A build usually takes ${durationOf(page.usualBuildSeconds)}`;
  if (page.status !== "building" || !page.movedAt) {
    return `${usual}.`;
  }
  return `${usual}, ${durationOf((now.getTime() - new Date(page.movedAt).getTime()) / MILLISECONDS)} so far.`;
}

export function waitingFirst(shelf: Shelf, cards: Card[]): { waiting: Card[]; rest: Card[] } {
  const waiting = shelf.kind === "all" ? cards.filter(waitsForMe) : [];
  return { waiting, rest: cardsOn(shelf, cards).filter((card) => !waiting.includes(card)) };
}

export interface Search {
  text: string;
  owner: string;
  part: "" | "yours" | "running" | "ended";
}

export const NO_SEARCH: Search = { text: "", owner: "", part: "" };

export const isSearching = ({ text, owner, part }: Search) => text.trim() !== "" || owner !== "" || part !== "";

const partOf = (card: Card): Search["part"] => {
  const tone = toneOf(card);
  return tone === "yours" || tone === "running" ? tone : "ended";
};

const plain = (text: string) => text.toLocaleLowerCase(PLAIN_LANGUAGE);

export function searched(cards: Card[], { text, owner, part }: Search): Card[] {
  const words = plain(text).split(/\s+/).filter(Boolean);
  return cards.filter(
    (card) =>
      words.every((word) => plain(`${card.title} ${card.owner}`).includes(word)) &&
      (owner === "" || card.owner === owner) &&
      (part === "" || partOf(card) === part),
  );
}

export const ownersOf = (cards: Card[]) => [...new Set(cards.map(({ owner }) => owner))].sort((a, b) => a.localeCompare(b, PLAIN_LANGUAGE));

const STEM = 5;
const SHORTEST_WORD = 4;
const SHARED_STEMS = 2;
const SHARED_PART = 0.5;
const SHOWN_SIMILAR = 2;
const COMMON_STEMS = new Set(["want", "would", "shoul", "could", "pleas", "scree", "show", "page", "with", "from", "that", "this", "when", "need", "have"]);

const stemsOf = (text: string) =>
  new Set(
    plain(text)
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word.length >= SHORTEST_WORD)
      .map((word) => word.slice(0, STEM))
      .filter((stem) => !COMMON_STEMS.has(stem)),
  );

export interface Similar {
  id: number;
  title: string;
  path: string;
  state: string;
}

export function similarTo(text: string, cards: Card[], news: News[]): Similar[] {
  const wanted = stemsOf(text);
  const isClose = (other: string) => {
    const shared = [...stemsOf(other)].filter((stem) => wanted.has(stem)).length;
    return shared >= SHARED_STEMS && shared / wanted.size >= SHARED_PART;
  };
  const known = cards.filter((card) => card.status !== "closed" && isClose(card.title));
  const released = news.filter((one) => !cards.some(({ id }) => id === one.id) && isClose(`${one.title} ${one.goal ?? ""}`));
  return [
    ...known.map((card) => ({ id: card.id, title: card.title, path: `/requests/${card.id}`, state: statusText(card) })),
    ...released.map(({ id, title }) => ({ id, title, path: "/news", state: "Live" })),
  ].slice(0, SHOWN_SIMILAR);
}

export const titleWith = (waiting: number) => (waiting > 0 ? `(${waiting}) ${APP_NAME}` : APP_NAME);

export interface Mark {
  x: number;
  y: number;
}

const percent = (part: number) => Math.round(part * WHOLE);

export const markText = (caption: string, { x, y }: Mark, text: string) =>
  `The place I marked on “${caption}” (${percent(x)}% from the left, ${percent(y)}% from the top): ${text.trim()}`;

export const NOTICE_TEXT: Record<NoticeKind, string> = {
  question: "When we have a question for you",
  summary: "When a summary is ready for your approval",
  result: "When the work is done and the result is here",
  live: "When a change goes live",
  stopped: "When the work stops",
  returned: "When a change does not go live",
  waiting: "When your answer has been awaited for a day",
  approval: "When a pull request waits for approval",
  trouble: "When somebody else's work stops or is taken back",
  spend: "When the month's spending reaches 80% and 100%",
  opened: "When a new request is opened",
};

export function figuresOf(metrics: Metrics): Figure[] {
  const none = "None yet";
  const whenFinished = (value: string) => (metrics.finished > 0 ? value : none);
  const whenAccepted = (value: string) => (metrics.accepted > 0 ? value : none);
  return [
    { label: "Requests that went live", value: String(metrics.finished) },
    { label: "Cost of a request", value: whenFinished(dollars(metrics.medianCents)) },
    { label: "Questions per request", value: whenAccepted(String(metrics.medianQuestions)) },
    { label: "Accepted at the first try", value: whenAccepted(`${metrics.acceptedAtOnce} / ${metrics.accepted}`) },
    { label: "From approved summary to approved result", value: whenAccepted(duration(metrics.medianBuildMinutes)) },
    { label: "Said it helped", value: metrics.judged > 0 ? `${metrics.worked} / ${metrics.judged}` : none },
    { label: "From approved result to live", value: whenFinished(duration(metrics.medianLiveMinutes)) },
  ];
}

export function statusCounts(metrics: Metrics): Figure[] {
  return (Object.keys(STATUS_TEXT) as Status[])
    .filter((status) => metrics.byStatus[status])
    .map((status) => ({ label: STATUS_TEXT[status].replace("your approval", "approval"), value: String(metrics.byStatus[status]) }));
}

export const spentShare = (metrics: Metrics) => Math.min(100, Math.round((100 * metrics.monthCents) / metrics.monthLimitCents));

const STAGE_TEXT: Partial<Record<Status, string>> = {
  asking: "Questions",
  summary: "Approval of the summary",
  building: "Build",
  result: "Approval of the result",
  review: "Final check",
};

export interface Bar {
  label: string;
  value: string;
  share: number;
  isLongest: boolean;
}

const barsOf = (rows: { label: string; amount: number; value: string }[]): Bar[] => {
  const longest = Math.max(1, ...rows.map(({ amount }) => amount));
  return rows.map(({ label, amount, value }) => ({
    label,
    value,
    share: Math.round((WHOLE * amount) / longest),
    isLongest: amount === longest,
  }));
};

export const stageBars = (metrics: Metrics) =>
  barsOf(
    (Object.keys(STAGE_TEXT) as Status[]).flatMap((stage) => {
      const minutes = metrics.stageMinutes[stage];
      return minutes === undefined ? [] : [{ label: STAGE_TEXT[stage] ?? "", amount: minutes, value: duration(minutes) }];
    }),
  );

export const peopleBars = (metrics: Metrics) =>
  barsOf(metrics.people.map(({ name, cents, requests }) => ({ label: name, amount: cents, value: `${dollars(cents)}, ${requests} ${requests === 1 ? "request" : "requests"}` })));

const MONTH = new Intl.DateTimeFormat(PLAIN_LANGUAGE, { month: "short", timeZone: "UTC" });

export const monthBars = (metrics: Metrics) =>
  barsOf(
    metrics.months.map(({ month, cents, finished }) => ({
      label: MONTH.format(new Date(`${month}-01T00:00:00Z`)),
      amount: cents,
      value: finished > 0 ? `${dollars(cents)}, ${finished} live` : dollars(cents),
    })),
  );
