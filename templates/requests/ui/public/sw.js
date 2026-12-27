self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

const showBadge = (count) => (count > 0 ? self.navigator.setAppBadge?.(count) : self.navigator.clearAppBadge?.());

self.addEventListener("push", (event) => {
  const { title, body, path, tag, count } = event.data.json();
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, {
        body,
        tag,
        renotify: true,
        lang: "en",
        icon: "/icon-192.png",
        badge: "/badge.png",
        data: { path },
      }),
      Promise.resolve(showBadge(count)).catch(() => undefined),
    ]),
  );
});

const openAt = async (path) => {
  const address = new URL(path, self.location.origin).href;
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const open = windows.find((one) => one.url === address) ?? windows[0];
  if (!open) {
    return self.clients.openWindow(address);
  }
  await open.focus();
  return open.url === address ? open : open.navigate(address).catch(() => self.clients.openWindow(address));
};

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(openAt(event.notification.data.path));
});
