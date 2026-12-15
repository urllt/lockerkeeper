/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />
// Service worker: only for push notifications (iPhone home screen app, Android, desktop).
// It doesn't cache anything – the app always loads fresh from the server.
const sw = self as unknown as ServiceWorkerGlobalScope;

sw.addEventListener('install', () => sw.skipWaiting());
sw.addEventListener('activate', (event) => event.waitUntil(sw.clients.claim()));

type Message = { title?: string; body?: string; url?: string; tag?: string };

sw.addEventListener('push', (event) => {
	let msg: Message = {};
	try {
		msg = event.data?.json() ?? {};
	} catch {
		msg = { body: event.data?.text() };
	}
	event.waitUntil(
		sw.registration.showNotification(msg.title || 'Kabinenwart', {
			body: msg.body || '',
			icon: '/icons/icon-192.png',
			badge: '/icons/icon-192.png',
			tag: msg.tag,
			data: { url: msg.url || '/admin/events' }
		})
	);
});

// Tapping the notification: to the right page – in an open window of the app if there is one.
sw.addEventListener('notificationclick', (event) => {
	event.notification.close();
	const url = new URL((event.notification.data?.url as string) || '/', sw.location.origin).href;
	event.waitUntil(
		(async () => {
			const windows = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true });
			const open = windows.find((w) => new URL(w.url).origin === sw.location.origin);
			if (open) {
				await open.focus();
				return open.navigate(url);
			}
			return sw.clients.openWindow(url);
		})()
	);
});
