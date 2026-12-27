import type { Card, Device, Folder, Metrics, News, NoticeChoice, NoticeSettings, Page, Place, Said, Step, User, Verdict } from "@/model";

const SIGNED_OUT = 401;
const NO_CONTENT = 204;
const UNREACHABLE = "No connection. Check your network and try again.";

export class CallError extends Error {
  constructor(
    message: string,
    readonly signedOut: boolean,
  ) {
    super(message);
  }
}

const call = <T>(method: string, path: string, body?: unknown) =>
  send<T>(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

async function send<T>(path: string, options: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, options);
  } catch {
    throw new CallError(UNREACHABLE, false);
  }
  if (response.status === NO_CONTENT) {
    return undefined as T;
  }
  const answer = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new CallError(answer.error ?? UNREACHABLE, response.status === SIGNED_OUT);
  }
  return answer as T;
}

export interface Opening extends Said {
  folderId?: number;
  followsId?: number;
}

export type Action = "approve" | "accept" | "retry" | "cancel";

export const api = {
  me: () => call<User>("GET", "/api/session"),
  signIn: (login: string, password: string) => call<User>("POST", "/api/session", { login, password }),
  signOut: () => call<void>("DELETE", "/api/session"),
  invitedName: (token: string) => call<{ name: string }>("GET", `/api/invites/${encodeURIComponent(token)}`),
  acceptInvite: (token: string, login: string, password: string) =>
    call<User>("POST", `/api/invites/${encodeURIComponent(token)}`, { login, password }),
  invite: (name: string) => call<{ link: string }>("POST", "/api/invites", { name }),
  users: () => call<User[]>("GET", "/api/users"),
  setDisabled: (id: number, disabled: boolean) => call<void>("POST", `/api/users/${id}/disabled`, { disabled }),
  requests: () => call<Card[]>("GET", "/api/requests"),
  open: (opening: Opening) => call<{ id: number }>("POST", "/api/requests", opening),
  request: (id: number) => call<Page>("GET", `/api/requests/${id}`),
  say: (id: number, said: Said) => call<Page>("POST", `/api/requests/${id}/messages`, said),
  addFile: (file: Blob, name = "") => send<{ id: string }>(`/api/pictures?name=${encodeURIComponent(name)}`, { method: "POST", body: file }),
  steps: (id: number) => call<Step[]>("GET", `/api/requests/${id}/steps`),
  judge: (id: number, verdict: Verdict) => call<Page>("POST", `/api/requests/${id}/verdict`, { verdict }),
  news: () => call<News[]>("GET", "/api/news"),
  notices: () => call<NoticeSettings>("GET", "/api/notices"),
  chooseNotice: (choice: NoticeChoice) => call<void>("PUT", "/api/notices", choice),
  addDevice: (device: Device) => call<void>("POST", "/api/devices", device),
  removeDevice: (endpoint: string) => call<void>("DELETE", "/api/devices", { endpoint }),
  act: (id: number, action: Action) => call<Page>("POST", `/api/requests/${id}/${action}`),
  put: (id: number, { folderId, archived }: Place) => call<void>("PUT", `/api/requests/${id}/place`, { folderId, archived }),
  folders: () => call<Folder[]>("GET", "/api/folders"),
  addFolder: (name: string) => call<Folder>("POST", "/api/folders", { name }),
  renameFolder: (id: number, name: string) => call<void>("PUT", `/api/folders/${id}`, { name }),
  removeFolder: (id: number) => call<void>("DELETE", `/api/folders/${id}`),
  metrics: () => call<Metrics>("GET", "/api/metrics"),
};

export const screenshotUrl = (id: number, file: string) => `/api/requests/${id}/screenshots/${encodeURIComponent(file)}`;

export const fileUrl = (id: number, file: string) => `/api/requests/${id}/pictures/${encodeURIComponent(file)}`;
