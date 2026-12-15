// Push notifications on this device (see service-worker.ts and backend/pb_hooks/notify.pb.js).
// iPhone/iPad: only in the app on the home screen (iOS 16.4+); Android and desktop: in the browser.
import { pb } from './pb';

export type PushState =
	| 'unsupported' // this browser can't do push
	| 'ios-browser' // iPhone/iPad in Safari: first add to the home screen
	| 'denied' // notifications blocked in the phone's settings
	| 'off' // possible, not switched on on this device
	| 'on'; // this device gets push messages

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

async function registration() {
	return (await navigator.serviceWorker.getRegistration()) ?? navigator.serviceWorker.register('/service-worker.js');
}

export async function pushState(): Promise<PushState> {
	if (!supported()) return isIos() && !standalone() ? 'ios-browser' : 'unsupported';
	if (Notification.permission === 'denied') return 'denied';
	const sub = await (await registration()).pushManager.getSubscription();
	return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

/** A short name for the device list, e.g. "iPhone" or "Android". */
function deviceName() {
	const ua = navigator.userAgent;
	if (/iPhone/.test(ua)) return 'iPhone';
	if (/iPad/.test(ua) || isIos()) return 'iPad';
	if (/Android/.test(ua)) return 'Android';
	if (/Mac/.test(ua)) return 'Mac';
	if (/Windows/.test(ua)) return 'Windows';
	return 'Browser';
}

const fromB64u = (s: string) => {
	const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
	return Uint8Array.from(b, (c) => c.charCodeAt(0));
};

/** Asks for permission (must be called from a tap) and registers this device. */
export async function enablePush(): Promise<PushState> {
	const permission = await Notification.requestPermission();
	if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off';
	const { publicKey } = await pb.send<{ publicKey: string }>('/api/lockerkeeper/push/key', { method: 'GET' });
	const reg = await registration();
	await navigator.serviceWorker.ready;
	let sub = await reg.pushManager.getSubscription();
	if (sub) {
		// subscribed with another server key (e.g. after a reset) – start over
		const current = sub.options.applicationServerKey ? new Uint8Array(sub.options.applicationServerKey) : null;
		if (!current || current.join() !== fromB64u(publicKey).join()) {
			await sub.unsubscribe();
			sub = null;
		}
	}
	try {
		sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromB64u(publicKey) });
	} catch {
		// e.g. private browsing, no connection to the push service of Apple/Google
		throw new Error(
			'Push konnte auf diesem Gerät nicht eingeschaltet werden. Bitte prüfe, ob Mitteilungen erlaubt sind (nicht im privaten Modus), und versuche es nochmal.'
		);
	}
	const json = sub.toJSON();
	await pb.send('/api/lockerkeeper/push/subscribe', {
		method: 'POST',
		body: { endpoint: json.endpoint, keys: json.keys, device: deviceName() }
	});
	return 'on';
}

/** Stops push messages on this device (also when logging out). */
export async function disablePush(): Promise<PushState> {
	if (!supported()) return pushState();
	const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
	if (sub) {
		await pb.send('/api/lockerkeeper/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }).catch(() => {});
		await sub.unsubscribe();
	}
	return pushState();
}

export async function testPush(): Promise<number> {
	return (await pb.send<{ reached: number }>('/api/lockerkeeper/push/test', { method: 'POST' })).reached;
}
