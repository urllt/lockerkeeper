// Pure logic for the duty checklist (rows = members, columns = duty type × round).
// No framework or API code here, so it can be unit tested with `node --test`.
import type { DutyCheck, DutyType, Member, MemberRole } from './types.ts';

export interface Column {
	type: DutyType;
	round: number;
	/** e.g. "Trikots 2" */
	label: string;
}

export interface ColumnStatus {
	done: number;
	total: number;
	open: Member[];
}

export const cellKey = (memberId: string, typeId: string, round: number) => `${memberId}|${typeId}|${round}`;

export function indexChecks(checks: DutyCheck[]) {
	const map = new Map<string, DutyCheck>();
	for (const c of checks) map.set(cellKey(c.member, c.duty_type, c.round), c);
	return map;
}

/** Role groups in list order. */
export const ROLES: { id: MemberRole; label: string; plural: string }[] = [
	{ id: 'player', label: 'Spieler:in', plural: 'Spieler:innen' },
	{ id: 'inactive', label: 'Inaktiv', plural: 'Inaktiv' },
	{ id: 'staff', label: 'Trainer/Betreuer', plural: 'Trainer & Betreuer' }
];

/** Members without a role count as players. */
export const roleOf = (m: Member): MemberRole => m.role || 'player';

/** Inactive members are shown, but don't count for a round. */
export const counts = (m: Member) => roleOf(m) !== 'inactive';

/** List order: players, inactive, staff – each alphabetically. */
export function rowsOf(members: Member[]) {
	const rank = (m: Member) => ROLES.findIndex((r) => r.id === roleOf(m));
	return [...members].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'de'));
}

export const isExcluded = (member: Member, typeId: string) => (member.excluded_duty_types ?? []).includes(typeId);

/** Number of rounds of a duty type – at least 1, and never hiding a round that has ticks. */
export function roundCount(type: DutyType, checks: DutyCheck[]) {
	let max = Math.max(1, type.rounds || 0);
	for (const c of checks) if (c.duty_type === type.id && c.round > max) max = c.round;
	return max;
}

/**
 * All columns, grouped by duty type (in `sort` order), rounds ascending.
 * With `lastRounds`, only the newest N rounds of each type are returned.
 */
export function columnsOf(dutyTypes: DutyType[], checks: DutyCheck[], lastRounds?: number): Column[] {
	const sorted = [...dutyTypes].sort((a, b) => (a.sort || 0) - (b.sort || 0) || a.name.localeCompare(b.name, 'de'));
	const cols: Column[] = [];
	for (const type of sorted) {
		const n = roundCount(type, checks);
		const first = lastRounds ? Math.max(1, n - lastRounds + 1) : 1;
		for (let round = first; round <= n; round++) cols.push({ type, round, label: `${type.name} ${round}` });
	}
	return cols;
}

export function columnStatus(col: Column, rows: Member[], index: Map<string, DutyCheck>): ColumnStatus {
	const eligible = rows.filter((m) => counts(m) && !isExcluded(m, col.type.id));
	const open = eligible.filter((m) => !index.has(cellKey(m.id, col.type.id, col.round)));
	return { done: eligible.length - open.length, total: eligible.length, open };
}

/** Oldest round of a duty type that still has open boxes (or the newest round if all are done). */
export function currentRound(type: DutyType, rows: Member[], checks: DutyCheck[], index: Map<string, DutyCheck>) {
	const n = roundCount(type, checks);
	for (let round = 1; round <= n; round++) {
		if (columnStatus({ type, round, label: '' }, rows, index).open.length > 0) return round;
	}
	return n;
}
