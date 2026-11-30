import { pb, withKey } from './pb';
import type { DutyCheck, DutyType, Member, Team, TeamEvent, TeamRole } from './types';

export interface TeamData {
	team: Team;
	members: Member[];
	dutyTypes: DutyType[];
	events: TeamEvent[];
	checks: DutyCheck[];
	roles: TeamRole[];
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
	const [members, dutyTypes, events, checks, roles] = await Promise.all([
		pb.collection('members').getFullList<Member>({ ...o, filter: byTeam, sort: 'sort,name' }),
		pb.collection('duty_types').getFullList<DutyType>({ ...o, filter: byTeam, sort: 'sort,name' }),
		pb.collection('events').getFullList<TeamEvent>({ ...o, filter: byTeam, sort: 'start' }),
		pb.collection('duty_checks').getFullList<DutyCheck>({ ...o, filter: byTeam }),
		pb.collection('team_roles').getFullList<TeamRole>({ ...o, filter: byTeam, sort: 'sort,name' })
	]);
	return { team, members, dutyTypes, events, checks, roles };
}
