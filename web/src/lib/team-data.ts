import { pb, withKey } from './pb';
import type { Contribution, DutyCheck, DutyType, EventTask, Member, Penalty, PenaltyType, Team, TeamEvent, Transaction } from './types';

export interface TeamData {
	team: Team;
	members: Member[];
	dutyTypes: DutyType[];
	events: TeamEvent[];
	checks: DutyCheck[];
	/** Tasks at events (Thekendienst …). */
	tasks: EventTask[];
}

/**
 * Loads everything of one team. Either with the public key (visitors) or,
 * without key, with the logged-in staff account.
 */
export async function loadTeamData(opts: { key?: string; teamId?: string }): Promise<TeamData | null> {
	const o = opts.key ? withKey(opts.key) : {};
	const team = opts.key
		? (await pb.collection('teams').getList<Team>(1, 1, { ...o, filter: pb.filter('public_key = {:key}', { key: opts.key }) })).items[0]
		: await pb.collection('teams').getOne<Team>(opts.teamId!);
	if (!team) return null;

	const byTeam = pb.filter('team = {:team}', { team: team.id });
	const [members, dutyTypes, events, checks, tasks] = await Promise.all([
		// Sorted here: the public link may not sort by the full name (it would reveal it).
		pb.collection('members').getFullList<Member>({ ...o, filter: byTeam }).then((l) => l.sort((a, b) => a.name.localeCompare(b.name, 'de'))),
		pb.collection('duty_types').getFullList<DutyType>({ ...o, filter: byTeam, sort: 'sort,name' }),
		pb.collection('events').getFullList<TeamEvent>({ ...o, filter: byTeam, sort: 'start' }),
		pb.collection('duty_checks').getFullList<DutyCheck>({ ...o, filter: byTeam }),
		pb.collection('event_tasks').getFullList<EventTask>({ ...o, filter: byTeam, sort: 'sort,created' })
	]);
	return { team, members, dutyTypes, events, checks, tasks };
}

/** What the public team view shows of the team fund (only if the coach switched it on). */
export interface PublicFund {
	enabled: boolean;
	contributions: Contribution[];
	/** Contribution payments as minimal transactions (member, contribution, date). */
	transactions: Transaction[];
	/** Open fines only. */
	penalties: (Penalty & { description: string })[];
	/** The fines catalogue. */
	penaltyTypes: PenaltyType[];
	/** TEMPORARY: balance and all bookings, if the coach switched it on – null otherwise. */
	ledger: Transaction[] | null;
	/** TEMPORARY (with the bookings): paid / done fines with the date – null otherwise. */
	settled: (Penalty & { description: string })[] | null;
}

/**
 * Public team view: all contributions with who has paid them, and all open fines.
 * Shaped like the records of the Kasse tab, so the same components and helpers work.
 */
export async function loadPublicFund(key: string): Promise<PublicFund> {
	const res = await pb.send<{
		enabled: boolean;
		contributions: { id: string; name: string; amount: number; due: string }[];
		payments: { contribution: string; member: string; date: string }[];
		penalties: { member: string; title: string; amount: number; date: string; description: string }[];
		penaltyTypes?: { id: string; name: string; kind: PenaltyType['kind']; amount: number; per_minutes: number; description: string }[];
		ledger?: { id: string; date: string; amount: number; category: Transaction['category']; description: string; member: string }[] | null;
		settled?: { member: string; title: string; amount: number; date: string; settled_at: string }[] | null;
	}>(`/api/lockerkeeper/public/${encodeURIComponent(key)}/fund`, {});
	const base = { created: '', updated: '', team: '' };
	return {
		enabled: res.enabled,
		contributions: res.contributions.map((c) => ({ ...base, ...c })),
		transactions: res.payments.map((p, i) => ({
			...base,
			id: `t${i}`,
			date: p.date,
			amount: 0,
			category: 'contribution',
			description: '',
			member: p.member,
			penalty: '',
			contribution: p.contribution,
			booked_by: ''
		})),
		penalties: res.penalties.map((p, i) => ({ ...base, ...p, id: `p${i}`, penalty_type: '', note: '', done_at: '' })),
		penaltyTypes: (res.penaltyTypes ?? []).map((t) => ({ ...base, ...t })),
		ledger: res.ledger ? res.ledger.map((t) => ({ ...base, ...t, penalty: '', contribution: '', booked_by: '' })) : null,
		settled: res.settled
			? res.settled.map((p, i) => ({ ...base, ...p, id: `s${i}`, penalty_type: '', note: '', description: '', done_at: p.settled_at }))
			: null
	};
}
