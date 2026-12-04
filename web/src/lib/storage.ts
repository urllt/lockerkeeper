// What this browser remembers (localStorage): the last opened team and, per team link,
// which name "Ich bin" is.

const LAST_TEAM = 'lockerkeeper:last-team';
const meKey = (teamKey: string) => `lockerkeeper:me:${teamKey}`;

/** Team code of the last opened team link ('' if none) – "Zu meinem Team" on the start page. */
export const lastTeam = () => (typeof localStorage === 'undefined' ? '' : (localStorage.getItem(LAST_TEAM) ?? ''));
export const setLastTeam = (teamKey: string) => localStorage.setItem(LAST_TEAM, teamKey);

/** The member chosen under "Ich bin" on a team link ('' if none). */
export const chosenMember = (teamKey: string) => localStorage.getItem(meKey(teamKey)) ?? '';
export function setChosenMember(teamKey: string, memberId: string) {
	if (memberId) localStorage.setItem(meKey(teamKey), memberId);
	else localStorage.removeItem(meKey(teamKey));
}
