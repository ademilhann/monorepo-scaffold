import { describe, expect, it } from "vitest";
import type { Card, Message, Metrics, Page, Status, Step } from "../../src/model";
import {
  buildNoteOf,
  canContinue,
  cardsOn,
  conversationOf,
  duration,
  figuresOf,
  groupsOf,
  joinedSteps,
  markText,
  monthBars,
  movesOf,
  NO_SEARCH,
  ownersOf,
  peopleBars,
  placeOn,
  searched,
  shelfAt,
  similarTo,
  spentShare,
  stageBars,
  stampOf,
  stationsOf,
  statusCounts,
  statusText,
  titleWith,
  toneOf,
  waitingFirst,
  waitsForMe,
} from "../../src/view";

const card = (status: Status, more: Partial<Card> = {}): Card => ({
  id: 1,
  title: "Request",
  owner: "Grace",
  status,
  working: false,
  waiting: false,
  canRetry: false,
  createdAt: "2026-12-26T08:00:00Z",
  folderId: 0,
  archived: false,
  mine: true,
  ...more,
});

const question: Message = {
  id: 2,
  author: "agent",
  kind: "question",
  text: "Which one?",
  createdAt: "2026-12-26T08:00:00Z",
  payload: { question: "Which one?", options: [{ label: "A" }, { label: "B" }], recommended: 0 },
};
const answer: Message = { id: 3, author: "user", kind: "text", text: "A", createdAt: "2026-12-26T08:01:00Z" };
const page = (status: Status, messages: Message[], more: Partial<Card> = {}): Page => ({ ...card(status, more), messages });

const metrics: Metrics = {
  byStatus: { live: 2, summary: 1 },
  monthCents: 4500,
  monthLimitCents: 18000,
  finished: 2,
  medianCents: 640,
  medianQuestions: 4,
  acceptedAtOnce: 1,
  accepted: 2,
  medianBuildMinutes: 95,
  medianLiveMinutes: 30,
  worked: 1,
  judged: 2,
  stageMinutes: { building: 30, review: 90 },
  months: [{ month: "2026-12", cents: 400, finished: 1 }],
  people: [{ name: "Grace", cents: 400, requests: 2 }],
};

describe("conversationOf", () => {
  it("opens the question only while its answer is awaited", () => {
    expect(conversationOf(page("asking", [question], { waiting: true })).openMessage).toBe(question);
    expect(conversationOf(page("asking", [question, answer], { working: true })).openMessage).toBeNull();
    expect(conversationOf(page("closed", [question])).openMessage).toBeNull();
  });

  it("opens only the newest summary", () => {
    const summary = (id: number): Message => ({
      id,
      author: "agent",
      kind: "summary",
      text: "Summary",
      createdAt: "2026-12-26T08:00:00Z",
      payload: { title: "Summary", goal: "", changes: [], losses: null, out_of_scope: null, acceptance: [] },
    });
    expect(conversationOf(page("summary", [summary(1), answer, summary(4)])).openMessage?.id).toBe(4);
    expect(conversationOf(page("asking", [summary(1), answer])).openMessage).toBeNull();
  });

  it("folds every summary and result but the newest", () => {
    const sheet = (id: number, kind: "summary" | "result") => ({ ...question, id, kind }) as unknown as Message;
    const messages = [question, sheet(5, "summary"), answer, sheet(6, "result"), sheet(7, "result")];
    expect([...conversationOf(page("result", messages)).foldedIds]).toEqual([5, 6]);
    expect([...conversationOf(page("asking", [question])).foldedIds]).toEqual([]);
  });

  it("lets the user write only where a message is accepted", () => {
    const writable = (["asking", "summary", "building", "result", "review", "live", "stopped"] as Status[]).filter(
      (status) => conversationOf(page(status, [])).canWrite,
    );
    expect(writable).toEqual(["asking", "summary", "result"]);
  });

  it("says what is going on while the agent works", () => {
    expect(conversationOf(page("building", [], { working: true })).workingText).toContain("the work goes on");
    expect(conversationOf(page("review", [])).workingText).toContain("final check");
    expect(conversationOf(page("asking", [], { waiting: true })).workingText).toBeNull();
  });
});

describe("status", () => {
  it("marks what waits for the user", () => {
    expect((["summary", "result", "stopped"] as Status[]).map((status) => toneOf(card(status)))).toEqual(["yours", "yours", "yours"]);
    expect(toneOf(card("asking", { waiting: true }))).toBe("yours");
    expect(toneOf(card("building"))).toBe("running");
    expect(statusText(card("asking", { waiting: true }))).toBe("Waiting for your answer");
  });

  it("puts waiting requests first and leaves out empty groups", () => {
    const groups = groupsOf([card("live"), card("result")]);
    expect(groups.map((group) => group.title)).toEqual(["Waiting for you", "Done"]);
  });

  it("shows the way of a request, and none for one that left it", () => {
    expect(stationsOf("building")?.map((station) => station.state)).toEqual(["passed", "passed", "here", "ahead", "ahead", "ahead"]);
    expect(stationsOf("live")?.every((station) => station.state === "passed")).toBe(true);
    expect(stationsOf("stopped")).toBeNull();
  });
});

describe("metrics", () => {
  it("formats money and time for reading", () => {
    const values = Object.fromEntries(figuresOf(metrics).map((figure) => [figure.label, figure.value]));
    expect(values["Cost of a request"]).toBe("$6.40");
    expect(values["Accepted at the first try"]).toBe("1 / 2");
    expect(values["From approved summary to approved result"]).toBe("1 h 35 min");
    expect(duration(120)).toBe("2 h");
    expect(spentShare(metrics)).toBe(25);
    expect(statusCounts(metrics)).toEqual([
      { label: "Summary waits for approval", value: "1" },
      { label: "Live", value: "2" },
    ]);
  });

  it("shows no number before the first finished request", () => {
    const empty = figuresOf({ ...metrics, finished: 0, accepted: 0, judged: 0 });
    expect(empty.slice(1).every((figure) => figure.value === "None yet")).toBe(true);
  });
});

describe("folders and the archive", () => {
  const folders = [
    { id: 3, name: "Orders" },
    { id: 4, name: "Stock" },
  ];
  const loose = card("live", { id: 1 });
  const filed = card("live", { id: 2, folderId: 3 });
  const archived = card("live", { id: 5, folderId: 3, archived: true });

  it("shows an archived request only in the archive", () => {
    const ids = (path: string) => cardsOn(shelfAt(path) ?? { kind: "all" }, [loose, filed, archived]).map(({ id }) => id);
    expect(ids("/")).toEqual([1, 2]);
    expect(ids("/folder/3")).toEqual([2]);
    expect(ids("/archive")).toEqual([5]);
    expect(shelfAt("/requests/3")).toBeNull();
  });

  it("remembers the folder of an archived request and forgets it when dropped on all", () => {
    expect(placeOn({ kind: "archive" }, filed)).toEqual({ folderId: 3, archived: true });
    expect(placeOn({ kind: "folder", id: 4 }, archived)).toEqual({ folderId: 4, archived: false });
    expect(placeOn({ kind: "all" }, filed)).toEqual({ folderId: 0, archived: false });
  });

  it("offers only moves that change something", () => {
    const labels = (one: Card) => movesOf(one, folders).map(({ label }) => label);
    expect(labels(loose)).toEqual(["Orders", "Stock", "Archive it"]);
    expect(labels(filed)).toEqual(["Stock", "Take out of the folder", "Archive it"]);
    expect(labels(archived)).toEqual(["Take out of the archive", "Orders", "Stock"]);
  });
});

describe("joinedSteps", () => {
  const step = (id: number, kind: Step["kind"], detail?: string): Step => ({ id, kind, detail, at: "2026-12-26T08:00:00Z" });

  it("keeps the newest of equal neighbours and every different one", () => {
    const steps = [step(1, "read"), step(2, "read"), step(3, "write", "a.kt"), step(4, "write", "b.kt"), step(5, "read")];
    expect(joinedSteps(steps).map(({ id }) => id)).toEqual([2, 3, 4, 5]);
  });
});

describe("waitsForMe", () => {
  it("counts what the person can move forward, archived or not", () => {
    expect(waitsForMe(card("summary", { archived: true }))).toBe(true);
    expect(waitsForMe(card("building"))).toBe(false);
  });

  it("leaves the questions of somebody else to them", () => {
    expect(waitsForMe(card("asking", { mine: false, waiting: true }))).toBe(false);
  });
});

describe("waitingFirst", () => {
  it("brings an archived request back while it waits, and shows no request twice", () => {
    const archived = card("result", { id: 1, archived: true });
    const running = card("building", { id: 2 });
    const { waiting, rest } = waitingFirst({ kind: "all" }, [archived, running]);
    expect([waiting, rest]).toEqual([[archived], [running]]);
  });

  it("keeps a folder as it is", () => {
    expect(waitingFirst({ kind: "folder", id: 3 }, [card("result", { folderId: 3 })]).waiting).toEqual([]);
  });
});

describe("searched", () => {
  const cards = [
    card("live", { id: 1, title: "CANCELLED orders", archived: true }),
    card("building", { id: 2, title: "Payment state", owner: "Henry" }),
  ];
  const found = (search: Partial<typeof NO_SEARCH>) => searched(cards, { ...NO_SEARCH, ...search }).map(({ id }) => id);

  it("finds a word anywhere, the archive included", () => {
    expect(found({ text: "cancelled" })).toEqual([1]);
    expect(found({ text: "henry payment" })).toEqual([2]);
  });

  it("narrows by state and person", () => {
    expect(found({ part: "ended" })).toEqual([1]);
    expect(found({ owner: "Henry" })).toEqual([2]);
    expect(ownersOf(cards)).toEqual(["Grace", "Henry"]);
  });
});

describe("similarTo", () => {
  const known = card("building", { id: 4, title: "Hide cancelled orders from the list at first" });

  it("points at an open request about the same thing", () => {
    expect(similarTo("Keep cancelled orders out of the order list", [known], []).map(({ path }) => path)).toEqual(["/requests/4"]);
  });

  it("stays quiet about anything else", () => {
    expect(similarTo("I want to download the payment report", [known], [])).toEqual([]);
    expect(similarTo("", [known], [])).toEqual([]);
  });
});

describe("the times of a request", () => {
  const now = new Date("2026-12-26T12:10:00Z");

  it("names the day only when it is not today", () => {
    expect(stampOf("2026-12-26T15:00:00", new Date("2026-12-26T18:00:00"))).toBe("3:00 PM");
    expect(stampOf("2026-12-24T15:00:00", new Date("2026-12-26T18:00:00"))).toBe("December 24 3:00 PM");
  });

  it("tells the usual build time only when it is known", () => {
    const building = { ...page("building", []), movedAt: "2026-12-26T12:00:00Z" };
    expect(buildNoteOf(building, now)).toBeNull();
    expect(buildNoteOf({ ...building, usualBuildSeconds: 2400 }, now)).toBe("A build usually takes 40 min, 10 min so far.");
  });

  it("shows the step at which a request stopped", () => {
    expect(stationsOf("stopped", "building")?.map(({ state }) => state)).toEqual(["passed", "passed", "halted", "ahead", "ahead", "ahead"]);
  });
});

describe("canContinue", () => {
  it("lets only the owner build on an ended request", () => {
    expect(canContinue(page("live", []))).toBe(true);
    expect(canContinue(page("live", [], { mine: false }))).toBe(false);
    expect(canContinue(page("building", []))).toBe(false);
  });
});

describe("the bars of the metrics", () => {
  it("marks the longest step", () => {
    expect(stageBars(metrics).map(({ label, share, isLongest }) => [label, share, isLongest])).toEqual([
      ["Build", 33, false],
      ["Final check", 100, true],
    ]);
  });

  it("names the people and the months", () => {
    expect(peopleBars(metrics)[0]?.value).toBe("$4.00, 2 requests");
    expect(monthBars(metrics)[0]).toMatchObject({ label: "Dec", value: "$4.00, 1 live" });
  });
});

it("puts the waiting count in front of the title", () => {
  expect(titleWith(0)).toBe("MS Requests");
  expect(titleWith(2)).toBe("(2) MS Requests");
});

it("describes a marked place in words", () => {
  expect(markText("Orders", { x: 0.7, y: 0.256 }, " Here ")).toBe("The place I marked on “Orders” (70% from the left, 26% from the top): Here");
});
