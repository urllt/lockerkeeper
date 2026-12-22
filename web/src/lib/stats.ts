// Statistics: participation in trainings / games and the fines overview. Pure logic, unit tested
// (stats.test.ts); the pages are routes/(app)/stats.
import { groupOf } from './checklist.ts';
import { summarize } from './events.ts';
import { toDate } from './format.ts';
import { isMonetary, penaltyPayments } from './treasury.ts';
import type { Attendance, EventGuest, EventKind, Member, Penalty, PenaltyType, TeamEvent, Transaction } from './types.ts';

export type Period = 'season' | 'quarter' | 'month' | 'all';
export const PERIODS: { id: Period; label: string }[] = [
	{ id: 'season', label: 'Diese Saison' },
	{ id: 'quarter', label: 'Letzte 3 Monate' },
	{ id: 'month', label: 'Letzte 30 Tage' },
	{ id: 'all', label: 'Alles' }
];

/** Start of the period in ms. The handball season starts on 1 July. */
export function periodStart(period: Period, now: Date): number {
	const day = 24 * 3600 * 1000;
	if (period === 'month') return now.getTime() - 30 * day;
	if (period === 'quarter') return now.getTime() - 91 * day;
	if (period === 'season') return new Date(now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1, 6, 1).getTime();
	return 0;
}

export type Answer = 'yes' | 'maybe' | 'no' | 'open';

export interface ParticipationRow {
	member: Member;
	/** Answer per counted event (event id → answer); missing = not in the team yet then. */
	cells: Record<string, Answer>;
	/** Events the member could take part in (already in the team then). */
	events: number;
	yes: number;
	maybe: number;
	no: number;
	open: number;
	/** yes / events (0…1) */
	rate: number;
}

/**
 * Who came how often: past events of the chosen kinds since `from`, for every active player.
 * Answers count like on the event card (default answer and absences included). An event only
 * counts for members who were already in the list then (or who answered it). Events without any
 * answer and without a default answer are left out – they say nothing about who came.
 */
export function participation(
	events: TeamEvent[],
	members: Member[],
	attendance: Attendance[],
	guests: EventGuest[],
	opts: { kinds: EventKind[]; from: number; now: number }
) {
	const withAnswers = new Set(attendance.map((a) => a.event));
	const counted = events
		.filter((e) => opts.kinds.includes(e.kind))
		.filter((e) => {
			const t = toDate(e.start).getTime();
			return t >= opts.from && t < opts.now;
		})
		// Nobody answered and no default answer (e.g. imported before the app was used): no information.
		.filter((e) => e.default_answer || withAnswers.has(e.id));
	const players = members.filter((m) => groupOf(m) === 'player');
	const rows = new Map<string, ParticipationRow>(
		players.map((m) => [m.id, { member: m, cells: {}, events: 0, yes: 0, maybe: 0, no: 0, open: 0, rate: 0 }])
	);
	const answered = new Set(attendance.map((a) => `${a.event}|${a.member}`));
	let yesTotal = 0;
	for (const e of counted) {
		const start = toDate(e.start).getTime();
		const s = summarize(e.id, players, attendance, e.default_answer);
		yesTotal += s.yes.length;
		for (const key of ['yes', 'maybe', 'no', 'open'] as const) {
			for (const m of s[key]) {
				const row = rows.get(m.id);
				if (!row) continue;
				// Not in the team yet (added later) – unless they answered themselves.
				if (m.created && toDate(m.created).getTime() > start && !answered.has(`${e.id}|${m.id}`)) continue;
				row.events++;
				row[key]++;
				row.cells[e.id] = key;
			}
		}
	}
	const list = [...rows.values()].filter((r) => r.events > 0);
	for (const r of list) r.rate = r.yes / r.events;
	list.sort((a, b) => b.rate - a.rate || b.yes - a.yes || a.member.name.localeCompare(b.member.name, 'de'));
	const ids = new Set(counted.map((e) => e.id));
	const guestCount = guests.filter((g) => ids.has(g.event)).length;
	// Columns of the overview table: newest first, only events that count for at least one player;
	// per event the players who came and the guests.
	const shown = counted.filter((e) => list.some((r) => r.cells[e.id]));
	const columns = [...shown]
		.sort((a, b) => toDate(b.start).getTime() - toDate(a.start).getTime())
		.map((e) => ({
			event: e,
			yes: list.filter((r) => r.cells[e.id] === 'yes').length,
			guests: guests.filter((g) => g.event === e.id).length
		}));
	const average = list.length ? list.reduce((sum, r) => sum + r.rate, 0) / list.length : 0;
	return {
		events: shown.length,
		rows: list,
		columns,
		/** Average participation of the players (0…1). */
		average,
		/** Players who said yes per event, and guests per event. */
		yesPerEvent: shown.length ? yesTotal / shown.length : 0,
		guestsPerEvent: shown.length ? guestCount / shown.length : 0
	};
}

export interface FineRow {
	member: Member;
	count: number;
	/** Sum of the money fines */
	money: number;
	/** Money fines not paid yet */
	open: number;
	/** Non-monetary fines (e.g. bring a cake) and how many are still to do */
	other: number;
	otherOpen: number;
}

/**
 * Fines since `from`: totals, per person (most expensive first) and the most frequent fines –
 * grouped by catalogue entry, so "Zu spät (3 Min.)" and "Zu spät (7 Min.)" count as one.
 */
export function fines(penalties: Penalty[], members: Member[], transactions: Transaction[], opts: { from: number; types?: PenaltyType[] }) {
	const paid = penaltyPayments(transactions);
	const inPeriod = penalties.filter((p) => toDate(p.date).getTime() >= opts.from);
	const byMember = new Map<string, FineRow>();
	const byTitle = new Map<string, { title: string; count: number; money: number }>();
	const total = { count: 0, money: 0, open: 0, other: 0, otherOpen: 0 };
	for (const p of inPeriod) {
		const member = members.find((m) => m.id === p.member);
		if (!member) continue;
		const row = byMember.get(member.id) ?? { member, count: 0, money: 0, open: 0, other: 0, otherOpen: 0 };
		// Catalogue name if the fine comes from the catalogue, else its own title – one group per name.
		const key = opts.types?.find((t) => t.id === p.penalty_type)?.name || p.title;
		const type = byTitle.get(key) ?? { title: key, count: 0, money: 0 };
		row.count++;
		type.count++;
		total.count++;
		if (isMonetary(p)) {
			row.money += p.amount;
			type.money += p.amount;
			total.money += p.amount;
			if (!paid.has(p.id)) {
				row.open += p.amount;
				total.open += p.amount;
			}
		} else {
			row.other++;
			total.other++;
			if (!p.done_at) {
				row.otherOpen++;
				total.otherOpen++;
			}
		}
		byMember.set(member.id, row);
		byTitle.set(key, type);
	}
	const round = (n: number) => Math.round(n * 100) / 100;
	const rows = [...byMember.values()]
		.map((r) => ({ ...r, money: round(r.money), open: round(r.open) }))
		.sort((a, b) => b.money - a.money || b.count - a.count || a.member.name.localeCompare(b.member.name, 'de'));
	const types = [...byTitle.values()].sort((a, b) => b.count - a.count || b.money - a.money || a.title.localeCompare(b.title, 'de'));
	return { total: { ...total, money: round(total.money), open: round(total.open) }, rows, types };
}

/** "78 %" */
export const percent = (rate: number) => `${Math.round(rate * 100)} %`;
