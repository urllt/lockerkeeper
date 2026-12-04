// Pure logic for events: series, deadlines, answers, month grid. Unit tested (events.test.ts).
import { counts, groupOf, rowsOf } from './checklist.ts';
import { MSG, type Problem } from './validation.ts';
import type { Attendance, AttendanceStatus, DefaultAnswer, EventTask, Member, TeamEvent } from './types.ts';

/** PocketBase date string from a JS date. */
export const toPb = (d: Date) => d.toISOString().replace('T', ' ');
/** JS date from a PocketBase date string. */
export const fromPb = (value: string) => new Date(value.replace(' ', 'T'));

/** Local date + "HH:MM" → Date (in the browser's time zone). */
function at(date: string, time: string) {
	return new Date(`${date}T${time}`);
}

export type Repeat = 'none' | 'weekly' | 'biweekly';

export interface EventTimes {
	/** "YYYY-MM-DD" of the (first) event */
	date: string;
	/** "HH:MM" – meeting time, optional */
	meet: string;
	/** "HH:MM" – begin */
	start: string;
	/** "HH:MM" – end, optional */
	end: string;
	/** none = answers until the begin, hours = hours before the begin, weekday = last weekday + time before */
	deadlineMode: DeadlineMode;
	/** hours before the begin (mode "hours") */
	deadlineHours: number;
	/** 1 = Monday … 7 = Sunday (mode "weekday") */
	deadlineWeekday: number;
	/** "HH:MM" (mode "weekday") */
	deadlineTime: string;
}

export type DeadlineMode = 'none' | 'hours' | 'weekday';

/** Hours to choose from for "hours before the begin". */
export const DEADLINE_HOURS = [1, 2, 3, 6, 12, 24, 48, 72];

/** Weekday 1 = Monday … 7 = Sunday of a date (local time). */
const isoWeekday = (d: Date) => d.getDay() || 7;

/** Last given weekday + time before the begin, e.g. "Wednesday 20:00" for a game on Saturday. */
export function weekdayDeadline(start: Date, weekday: number, time: string): Date | null {
	for (let back = 0; back <= 7; back++) {
		const day = new Date(start);
		day.setDate(day.getDate() - back);
		if (isoWeekday(day) !== weekday) continue;
		const candidate = at(localDate(day), time);
		if (candidate < start) return candidate;
	}
	return null;
}

/** Deadline of an event starting at `start` (null = answers until the begin). */
export function deadlineOf(start: Date, t: Pick<EventTimes, 'deadlineMode' | 'deadlineHours' | 'deadlineWeekday' | 'deadlineTime'>) {
	if (t.deadlineMode === 'hours' && t.deadlineHours > 0) return new Date(start.getTime() - t.deadlineHours * 3600 * 1000);
	if (t.deadlineMode === 'weekday' && t.deadlineTime) return weekdayDeadline(start, t.deadlineWeekday, t.deadlineTime);
	return null;
}

/** Problem with the entered times (German), or null. The end must be after the begin. */
export function timesProblem(t: EventTimes): Problem<'meet' | 'end'> | null {
	if (t.meet && t.start && t.meet > t.start) return { field: 'meet', message: MSG.MEET_AFTER_START };
	if (t.end && t.start && t.end <= t.start) return { field: 'end', message: MSG.END_BEFORE_START };
	return null;
}

export const timesError = (t: EventTimes) => timesProblem(t)?.message ?? null;

/** Times of one event on a given day. */
export function timesOn(date: string, t: EventTimes) {
	const start = at(date, t.start);
	const meet = t.meet ? at(date, t.meet) : null;
	const end = t.end ? at(date, t.end) : null;
	const deadline = deadlineOf(start, t);
	return {
		start: toPb(start),
		meet: meet ? toPb(meet) : '',
		end: end ? toPb(end) : '',
		deadline: deadline ? toPb(deadline) : ''
	};
}

/** All dates of a series ("YYYY-MM-DD"), max. 104 events. */
export function seriesDates(first: string, repeat: Repeat, until: string): string[] {
	if (repeat === 'none' || !until) return [first];
	const step = repeat === 'weekly' ? 7 : 14;
	const out: string[] = [];
	const d = new Date(`${first}T12:00:00`);
	const last = new Date(`${until}T12:00:00`);
	while (d <= last && out.length < 104) {
		out.push(localDate(d));
		d.setDate(d.getDate() + step);
	}
	return out;
}

/** "YYYY-MM-DD" in local time. */
export function localDate(d: Date) {
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
/** "HH:MM" in local time ('' for empty). */
export function localTime(value: string) {
	if (!value) return '';
	const d = fromPb(value);
	return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Times of an existing event as form values. */
export function timesOf(ev: TeamEvent): EventTimes {
	const start = fromPb(ev.start);
	const base = { date: localDate(start), meet: localTime(ev.meet), start: localTime(ev.start), end: localTime(ev.end) };
	const none = { deadlineMode: 'none' as DeadlineMode, deadlineHours: 24, deadlineWeekday: 3, deadlineTime: '20:00' };
	if (!ev.deadline) return { ...base, ...none };
	const deadline = fromPb(ev.deadline);
	const hours = (start.getTime() - deadline.getTime()) / 3600000;
	// Imported games and deadlines that aren't a round number of hours: "weekday + time".
	const asWeekday = { deadlineWeekday: isoWeekday(deadline), deadlineTime: localTime(ev.deadline) };
	const exact = weekdayDeadline(start, asWeekday.deadlineWeekday, asWeekday.deadlineTime);
	const weekdayFits = !!exact && exact.getTime() === deadline.getTime();
	if (weekdayFits && (ev.import_uid || !DEADLINE_HOURS.includes(hours))) return { ...base, ...none, deadlineMode: 'weekday', ...asWeekday };
	return { ...base, ...none, deadlineMode: 'hours', deadlineHours: Math.round(hours * 100) / 100 };
}

/**
 * "This and all following": the given changes for the edited event and every later event of
 * the same series. Times keep each event's own day.
 */
export function followingUpdates(
	events: TeamEvent[],
	edited: TeamEvent,
	fields: Pick<TeamEvent, 'title' | 'kind' | 'location' | 'notes' | 'default_answer'>,
	times: EventTimes
) {
	const from = fromPb(edited.start).getTime();
	return events
		.filter((e) => e.series && e.series === edited.series && fromPb(e.start).getTime() >= from)
		.map((e) => {
			const day = e.id === edited.id ? times.date : localDate(fromPb(e.start));
			return { id: e.id, ...fields, ...timesOn(day, times) };
		});
}

/** Link that opens the place in the maps app (Google Maps works on every phone). */
export const mapsUrl = (ev: Pick<TeamEvent, 'location'>) =>
	`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ev.location.trim())}`;

/** Later events of the same series (incl. the given one). */
export const followingIds = (events: TeamEvent[], ev: TeamEvent) =>
	events
		.filter((e) => e.series && e.series === ev.series && fromPb(e.start).getTime() >= fromPb(ev.start).getTime())
		.map((e) => e.id);

/** Until when members can answer: the deadline, or – without one – the begin. */
export const answerLimit = (ev: TeamEvent) => fromPb(ev.deadline || ev.start).getTime();

/** "noch 2 Tage 3 Std." / "noch 10 Std. 40 Min." / "noch 5 Min." – null when over. */
export function countdown(until: number, now: number): string | null {
	const ms = until - now;
	if (ms <= 0) return null;
	const min = Math.floor(ms / 60000);
	const days = Math.floor(min / 1440);
	const hours = Math.floor((min % 1440) / 60);
	const mins = min % 60;
	if (days > 0) return `noch ${days} ${days === 1 ? 'Tag' : 'Tage'} ${hours} Std.`;
	if (hours > 0) return `noch ${hours} Std. ${mins} Min.`;
	return `noch ${Math.max(1, mins)} Min.`;
}

export interface AnswerSummary {
	yes: Member[];
	maybe: Member[];
	no: Member[];
	/** active members without an answer yet */
	open: Member[];
	/** Counted only because of the event's default answer (no own answer). */
	auto: Member[];
}

/** Who answered what for one event. */
/**
 * Who answered what. With a default answer ("yes" = everybody is in until they cancel, "no" =
 * everybody is out until they accept) nobody is open: members without an own answer get the
 * default and are listed in `auto` as well. Inactive members never count.
 */
export function summarize(eventId: string, members: Member[], attendance: Attendance[], defaultAnswer: DefaultAnswer = ''): AnswerSummary {
	const byMember = new Map<string, AttendanceStatus>();
	for (const a of attendance) if (a.event === eventId) byMember.set(a.member, a.status);
	const out: AnswerSummary = { yes: [], maybe: [], no: [], open: [], auto: [] };
	for (const m of rowsOf(members)) {
		const s = byMember.get(m.id);
		if (s) out[s].push(m);
		else if (!counts(m)) continue;
		else if (defaultAnswer) {
			out[defaultAnswer].push(m);
			out.auto.push(m);
		} else out.open.push(m);
	}
	return out;
}

/** Weeks (Monday first) of a month; days outside the month are null. */
export function monthGrid(year: number, month: number): (Date | null)[][] {
	const first = new Date(year, month, 1);
	const offset = (first.getDay() + 6) % 7; // Monday = 0
	const days = new Date(year, month + 1, 0).getDate();
	const cells: (Date | null)[] = Array(offset).fill(null);
	for (let d = 1; d <= days; d++) cells.push(new Date(year, month, d));
	while (cells.length % 7) cells.push(null);
	const weeks: (Date | null)[][] = [];
	for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
	return weeks;
}

export const newSeriesId = () =>
	Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');

// ---- Tasks at events (Thekendienst …) ----------------------------------------------------------

/** Tasks of one event, in the order they were added. */
export const tasksOf = (eventId: string, tasks: EventTask[]) =>
	tasks.filter((t) => t.event === eventId).sort((a, b) => (a.sort || 0) - (b.sort || 0) || a.created.localeCompare(b.created));

/** Task names used before, most used first – suggestions when adding a task. */
export function taskNames(tasks: EventTask[]): string[] {
	const count = new Map<string, number>();
	for (const t of tasks) count.set(t.name.trim(), (count.get(t.name.trim()) ?? 0) + 1);
	return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'de')).map(([name]) => name);
}

/** Who can be given a task: everybody except inactive members, players first. */
export const assignable = (members: Member[]) => rowsOf(members).filter((m) => groupOf(m) !== 'inactive');

export const TASK_NAME_MAX = 60;
