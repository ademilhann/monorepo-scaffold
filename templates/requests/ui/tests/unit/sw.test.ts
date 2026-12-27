import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";

const ORIGIN = "https://requests.example";

interface Window {
  url: string;
  focus: () => Promise<void>;
  navigate: (address: string) => Promise<void>;
}

const startWorker = (windows: Window[] = []) => {
  const handlers = new Map<string, (event: object) => void>();
  const showNotification = vi.fn();
  const setAppBadge = vi.fn();
  const openWindow = vi.fn();
  const worker = {
    addEventListener: (name: string, handler: (event: object) => void) => handlers.set(name, handler),
    location: { origin: ORIGIN },
    navigator: { setAppBadge },
    registration: { showNotification },
    clients: { matchAll: () => Promise.resolve(windows), openWindow },
  };
  new Function("self", readFileSync("public/sw.js", "utf8"))(worker);
  const send = async (name: string, event: object) => {
    let work: Promise<unknown> = Promise.resolve();
    handlers.get(name)?.({ ...event, waitUntil: (running: Promise<unknown>) => (work = running) });
    await work;
  };
  return { send, showNotification, setAppBadge, openWindow };
};

const tapOn = (path: string) => ({ notification: { close: vi.fn(), data: { path } } });

it("turns a push message into a notification that knows its request", async () => {
  const { send, showNotification, setAppBadge } = startWorker();
  await send("push", { data: { json: () => ({ title: "The result is ready", body: "Look at it and approve.", path: "/requests/1", tag: "request-1", count: 2 }) } });
  expect(showNotification).toHaveBeenCalledWith("The result is ready", expect.objectContaining({ body: "Look at it and approve.", tag: "request-1", data: { path: "/requests/1" } }));
  expect(setAppBadge).toHaveBeenCalledWith(2);
});

it("opens the request when no window is open", async () => {
  const { send, openWindow } = startWorker();
  await send("notificationclick", tapOn("/requests/1"));
  expect(openWindow).toHaveBeenCalledWith(`${ORIGIN}/requests/1`);
});

it("takes the open window to the request", async () => {
  const open = { url: `${ORIGIN}/`, focus: vi.fn().mockResolvedValue(undefined), navigate: vi.fn().mockResolvedValue(undefined) };
  const { send, openWindow } = startWorker([open]);
  await send("notificationclick", tapOn("/requests/1"));
  expect(open.navigate).toHaveBeenCalledWith(`${ORIGIN}/requests/1`);
  expect(openWindow).not.toHaveBeenCalled();
});
