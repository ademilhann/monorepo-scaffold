export type Status = "asking" | "summary" | "building" | "result" | "review" | "live" | "reverted" | "stopped" | "closed";

export interface User {
  id: number;
  login: string;
  name: string;
  admin: boolean;
  disabled: boolean;
}

export interface Folder {
  id: number;
  name: string;
}

export interface Place {
  folderId: number;
  archived: boolean;
}

export interface Step {
  id: number;
  kind: "prepare" | "read" | "search" | "write" | "check" | "command" | "review" | "note";
  detail?: string;
  at: string;
}

export interface Card extends Place {
  id: number;
  title: string;
  owner: string;
  status: Status;
  working: boolean;
  waiting: boolean;
  canRetry: boolean;
  createdAt: string;
  stopReason?: string;
  costCents?: number;
  prUrl?: string;
  publishProblem?: string;
  mine: boolean;
  endedIn?: Status;
  followsId?: number;
  verdict?: Verdict;
  buildSeconds?: number;
  movedAt?: string;
}

export type Verdict = "worked" | "failed";

export interface Said {
  text: string;
  pictures: string[];
  documents: Attached[];
}

export interface Attached {
  id: string;
  name: string;
}

export interface News {
  id: number;
  title: string;
  goal?: string;
  changes: string[] | null;
  howToCheck: string[] | null;
  releasedAt: string;
}

export type NoticeKind =
  | "question"
  | "summary"
  | "result"
  | "live"
  | "stopped"
  | "returned"
  | "waiting"
  | "approval"
  | "trouble"
  | "spend"
  | "opened";

export interface NoticeChoice {
  kind: NoticeKind;
  on: boolean;
}

export interface NoticeSettings {
  publicKey: string;
  choices: NoticeChoice[];
}

export interface Device {
  endpoint: string;
  key: string;
  secret: string;
}

export interface Option {
  label: string;
  detail?: string;
}

export interface Question {
  question: string;
  options: Option[];
  recommended: number;
}

export interface Brief {
  title: string;
  goal: string;
  changes: string[] | null;
  losses: string[] | null;
  out_of_scope: string[] | null;
  acceptance: string[] | null;
}

export interface Outcome {
  summary: string[] | null;
  how_to_check: string[] | null;
  risks: string[] | null;
  manual_steps: string[] | null;
  screenshots: Shot[] | null;
}

export interface Shot {
  file_id: string;
  caption: string;
  before_file_id?: string;
}

interface Turn {
  id: number;
  author: "user" | "agent" | "system";
  text: string;
  createdAt: string;
}

export type Message = Turn &
  (
    | { kind: "text" | "progress" | "closing"; payload?: { pictures?: string[]; documents?: Attached[] } }
    | { kind: "question"; payload: Question }
    | { kind: "summary"; payload: Brief }
    | { kind: "result"; payload: Outcome }
  );

export interface Page extends Card {
  messages: Message[];
  steps?: Step[];
  usualBuildSeconds?: number;
}

export interface Metrics {
  byStatus: Partial<Record<Status, number>>;
  monthCents: number;
  monthLimitCents: number;
  finished: number;
  medianCents: number;
  medianQuestions: number;
  acceptedAtOnce: number;
  accepted: number;
  medianBuildMinutes: number;
  medianLiveMinutes: number;
  worked: number;
  judged: number;
  stageMinutes: Partial<Record<Status, number>>;
  months: { month: string; cents: number; finished: number }[];
  people: { name: string; cents: number; requests: number }[];
}
