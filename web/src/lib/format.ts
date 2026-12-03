import type { EventKind } from './types';

/** PocketBase stores dates as "2026-01-31 18:00:00.000Z". */
export const toDate = (value: string) => new Date(value.replace(' ', 'T'));

export const formatDate = (value: string) =>
	toDate(value).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });

export const formatTime = (value: string) =>
	toDate(value).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

export const formatDateTime = (value: string) => `${formatDate(value)}, ${formatTime(value)} Uhr`;

/** Value for <input type="date"> / <input type="time"> in local time. */
export function toInputParts(value: string) {
	const d = toDate(value);
	const pad = (n: number) => String(n).padStart(2, '0');
	return {
		date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
		time: `${pad(d.getHours())}:${pad(d.getMinutes())}`
	};
}

/** Local date + time from form inputs → UTC string for PocketBase. */
export const fromInputParts = (date: string, time: string) =>
	new Date(`${date}T${time || '00:00'}`).toISOString().replace('T', ' ');

export const todayInput = () => toInputParts(new Date().toISOString()).date;

export const addDaysInput = (date: string, days: number) => {
	const d = new Date(`${date}T12:00`);
	d.setDate(d.getDate() + days);
	return toInputParts(d.toISOString()).date;
};

export const kindLabel: Record<EventKind, string> = {
	game: 'Spiel',
	training: 'Training',
	other: 'Sonstiges'
};

/** Weekdays, index 0 = Monday (deadlines "last Wednesday 20:00 before"). */
export const WEEKDAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];

/** Options for an event's default answer (form and settings). */
export const DEFAULT_ANSWERS: [string, string][] = [
	['', 'keine – jeder antwortet selbst'],
	['yes', '👍 alle zugesagt – wer nicht kann, sagt ab'],
	['no', '👎 alle abgesagt – wer kommt, sagt zu']
];
