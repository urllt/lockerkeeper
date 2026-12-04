import { pb, withKey } from './pb';
import type { Contribution, DutyCheck, DutyType, Member, Team, TeamEvent, Transaction } from './types';

export interface TeamData {
	team: Team;
	members: Member[];
	dutyTypes: DutyType[];
	events: TeamEvent[];
	checks: DutyCheck[];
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
	const [members, dutyTypes, events, checks] = await Promise.all([
		pb.collection('members').getFullList<Member>({ ...o, filter: byTeam, sort: 'name' }),
		pb.collection('duty_types').getFullList<DutyType>({ ...o, filter: byTeam, sort: 'sort,name' }),
		pb.collection('events').getFullList<TeamEvent>({ ...o, filter: byTeam, sort: 'start' }),
		pb.collection('duty_checks').getFullList<DutyCheck>({ ...o, filter: byTeam })
	]);
	return { team, members, dutyTypes, events, checks };
}

/**
 * Public team view: the contributions the treasurer marked "public" and who has paid them.
 * The payments come back as minimal transactions (member, contribution, date) so the
 * contribution list can be shown with the same component as in the Kasse tab.
 */
export async function loadPublicContributions(key: string): Promise<{ contributions: Contribution[]; transactions: Transaction[] }> {
	const res = await pb.send<{
		contributions: { id: string; name: string; amount: number; due: string }[];
		payments: { contribution: string; member: string; date: string }[];
	}>(`/api/lockerkeeper/public/${encodeURIComponent(key)}/contributions`, {});
	const base = { created: '', updated: '' };
	return {
		contributions: res.contributions.map((c) => ({ ...base, ...c, team: '', public: true })),
		transactions: res.payments.map((p, i) => ({
			...base,
			id: `p${i}`,
			team: '',
			date: p.date,
			amount: 0,
			category: 'contribution',
			description: '',
			member: p.member,
			penalty: '',
			contribution: p.contribution,
			booked_by: ''
		}))
	};
}
