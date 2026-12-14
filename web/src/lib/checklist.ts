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

/** All member roles (a member can have any combination). */
export const ROLES: { id: MemberRole; label: string }[] = [
	{ id: 'player', label: 'Spieler' },
	{ id: 'inactive', label: 'Inaktiv' },
	{ id: 'coach', label: 'Trainer' },
	{ id: 'staff', label: 'Betreuer' },
	{ id: 'treasurer', label: 'Kassenwart' }
];

export type Group = 'player' | 'inactive' | 'team';

/** List groups in order: players, inactive, then coaches / support staff / treasurer. */
export const GROUPS: { id: Group; label: string }[] = [
	{ id: 'player', label: 'Spieler' },
	{ id: 'inactive', label: 'Inaktiv' },
	{ id: 'team', label: 'Trainer, Betreuer & Kassenwart' }
];

/** Members without any role count as players. */
export const rolesOf = (m: Member): MemberRole[] => (m.roles?.length ? m.roles : ['player']);

export const hasRole = (m: Member, role: MemberRole) => rolesOf(m).includes(role);

/** Inactive wins over player; members who are neither go to the coach/staff group. */
export function groupOf(m: Member): Group {
	if (hasRole(m, 'inactive')) return 'inactive';
	if (hasRole(m, 'player')) return 'player';
	return 'team';
}

/** Inactive members are shown, but don't count for a round. */
export const counts = (m: Member) => !hasRole(m, 'inactive');

/** List order: players, inactive, coaches & staff – each alphabetically. */
export function rowsOf(members: Member[]) {
	const rank = (m: Member) => GROUPS.findIndex((g) => g.id === groupOf(m));
	return [...members].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'de'));
}

/** Readable role list, e.g. "Trainer, Kassenwart". */
export const roleLabels = (m: Member, skip: MemberRole[] = []) =>
	rolesOf(m)
		.filter((r) => !skip.includes(r))
		.map((r) => ROLES.find((x) => x.id === r)?.label ?? r)
		.join(', ');

export const isExcluded = (member: Member, typeId: string) => (member.excluded_duty_types ?? []).includes(typeId);

/** Number of rounds of a duty type – at least 1, and never hiding a round that has ticks. */
export function roundCount(type: DutyType, checks: DutyCheck[]) {
	let max = Math.max(1, type.rounds || 0);
	for (const c of checks) if (c.duty_type === type.id && c.round > max) max = c.round;
	return max;
}

/** A Merkliste ("Bier offen"): no rounds, no column – only the people on it. */
export const isList = (type: DutyType) => type.kind === 'list';

/** Duties done in turn (the columns of the checklist). */
export const rotations = (dutyTypes: DutyType[]) => dutyTypes.filter((t) => !isList(t));

/** Who is on a Merkliste, oldest entry first. Entries are duty_checks of the type. */
export function listEntries(type: DutyType, checks: DutyCheck[], members: Member[]) {
	const byId = new Map(members.map((m) => [m.id, m]));
	return checks
		.filter((c) => c.duty_type === type.id && byId.has(c.member))
		.sort((a, b) => (a.done_at || a.created).localeCompare(b.done_at || b.created))
		.map((check) => ({ check, member: byId.get(check.member)! }));
}

/**
 * All columns, grouped by duty type (in `sort` order), rounds ascending.
 * With `lastRounds`, only the newest N rounds of each type are returned.
 */
export function columnsOf(dutyTypes: DutyType[], checks: DutyCheck[], lastRounds?: number): Column[] {
	const sorted = rotations(dutyTypes).sort((a, b) => (a.sort || 0) - (b.sort || 0) || a.name.localeCompare(b.name, 'de'));
	const cols: Column[] = [];
	for (const type of sorted) {
		const n = roundCount(type, checks);
		const first = lastRounds ? Math.max(1, n - lastRounds + 1) : 1;
		for (let round = first; round <= n; round++) cols.push({ type, round, label: `${type.name} ${round}` });
	}
	return cols;
}

/**
 * At most `max` columns, for when not all of them fit on the screen. Per duty type the current
 * round (`current`: the oldest one with open boxes) and the rounds after it come first, then the
 * earlier ones, newest first. The duty types take turns, so each keeps at least one column.
 */
export function fitColumns(columns: Column[], max: number, current: Map<string, number>): Column[] {
	if (columns.length <= max) return columns;
	const byType = new Map<string, Column[]>();
	for (const c of columns) byType.set(c.type.id, [...(byType.get(c.type.id) ?? []), c]);
	const queues = [...byType].map(([id, cols]) => {
		const cur = current.get(id) ?? 1;
		return [...cols.filter((c) => c.round >= cur), ...cols.filter((c) => c.round < cur).reverse()];
	});
	const limit = Math.max(max, queues.length);
	const keep = new Set<Column>();
	for (let i = 0; keep.size < limit; i++) {
		const before = keep.size;
		for (const q of queues) if (q[i] && keep.size < limit) keep.add(q[i]);
		if (keep.size === before) break;
	}
	return columns.filter((c) => keep.has(c));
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
