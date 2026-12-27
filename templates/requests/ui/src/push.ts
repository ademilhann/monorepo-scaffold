import { api } from "./api";

const WORKER = "/sw.js";
const WANTED = "requests-notify:";
const LATER = "requests-notify-later";
const BASE64_BLOCK = 4;

export type PushState = "unsupported" | "install" | "blocked" | "off" | "on";

const isInstalled = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

const isApplePhone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

const isSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

async function subscription() {
  const worker = await navigator.serviceWorker.getRegistration(WORKER);
  return worker?.pushManager.getSubscription() ?? null;
}

export async function pushState(): Promise<PushState> {
  if (isApplePhone() && !isInstalled()) {
    return "install";
  }
  if (!isSupported()) {
    return "unsupported";
  }
  if (Notification.permission === "denied") {
    return "blocked";
  }
  return Notification.permission === "granted" && (await subscription()) ? "on" : "off";
}

function bytesOf(key: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((BASE64_BLOCK - (key.length % BASE64_BLOCK)) % BASE64_BLOCK);
  return Uint8Array.from(atob(key.replaceAll("-", "+").replaceAll("_", "/") + padding), (letter) => letter.charCodeAt(0));
}

async function register(login: string) {
  const { publicKey } = await api.notices();
  await navigator.serviceWorker.register(WORKER);
  const worker = await navigator.serviceWorker.ready;
  const made = await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytesOf(publicKey) });
  const { endpoint, keys } = made.toJSON();
  await api.addDevice({ endpoint: endpoint ?? "", key: keys?.p256dh ?? "", secret: keys?.auth ?? "" });
  localStorage.setItem(WANTED + login, "1");
}

export async function turnOn(login: string): Promise<PushState> {
  if ((await Notification.requestPermission()) === "granted") {
    await register(login);
  }
  return pushState();
}

async function dropDevice() {
  const made = isSupported() ? await subscription() : null;
  if (made) {
    await api.removeDevice(made.endpoint);
    await made.unsubscribe();
  }
}

export async function turnOff(login: string): Promise<PushState> {
  localStorage.removeItem(WANTED + login);
  await dropDevice();
  return pushState();
}

export async function resume(login: string) {
  if (isSupported() && Notification.permission === "granted" && localStorage.getItem(WANTED + login)) {
    await register(login);
  }
}

export const leaveDevice = () => dropDevice().catch(() => undefined);

export const isPostponed = () => localStorage.getItem(LATER) !== null;

export const postpone = () => localStorage.setItem(LATER, "1");
