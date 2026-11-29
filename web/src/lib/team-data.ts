import { pb, withKey } from './pb';
import type { Duty, DutyType, Member, Team, TeamEvent } from './types';

export interface TeamData {
	team: Team;
	members: Member[];
	dutyTypes: DutyType[];
	events: TeamEvent[];
	duties: Duty[];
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
	const [members, dutyTypes, events, duties] = await Promise.all([
		pb.collection('members').getFullList<Member>({ ...o, filter: byTeam, sort: 'name' }),
		pb.collection('duty_types').getFullList<DutyType>({ ...o, filter: byTeam, sort: 'sort,name' }),
		pb.collection('events').getFullList<TeamEvent>({ ...o, filter: byTeam, sort: 'start' }),
		pb.collection('duties').getFullList<Duty>({ ...o, filter: byTeam })
	]);
	return { team, members, dutyTypes, events, duties };
}

/** `${eventId}|${dutyTypeId}` → duty */
export function dutyIndex(duties: Duty[]) {
	const map = new Map<string, Duty>();
	for (const d of duties) map.set(`${d.event}|${d.duty_type}`, d);
	return map;
}

/** Number of duties per member and duty type for events in the past. */
export function dutyStats(data: TeamData, now = new Date()) {
	const past = new Set(data.events.filter((e) => new Date(e.start.replace(' ', 'T')) < now).map((e) => e.id));
	const stats = new Map<string, Map<string, number>>();
	for (const d of data.duties) {
		if (!past.has(d.event)) continue;
		const m = stats.get(d.member) ?? new Map<string, number>();
		m.set(d.duty_type, (m.get(d.duty_type) ?? 0) + 1);
		stats.set(d.member, m);
	}
	return stats;
}
