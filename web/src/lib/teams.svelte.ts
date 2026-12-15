// "Meine Teams": the teams of the logged-in account and switching between them.
// The account works in one team at a time (users.team); everything of a team stays in that team.
import { pb } from './pb';
import { auth } from './auth.svelte';
import { admin } from './admin-store.svelte';
import { treasury } from './treasury-store.svelte';
import type { MyTeam } from './types';

export const myTeams = $state<{ list: MyTeam[] }>({ list: [] });

/** Teams the account may work in (approved). */
export const approvedTeams = () => myTeams.list.filter((t) => t.status === 'approved');

export async function loadMyTeams() {
	if (!auth.user) {
		myTeams.list = [];
		return;
	}
	try {
		myTeams.list = (await pb.send<{ teams: MyTeam[] }>('/api/lockerkeeper/my-teams', {})).teams;
	} catch {
		// offline etc. – keep the last list
	}
}

/** Work in another team: the server switches, the session data and the team list follow. */
export async function switchTeam(team: string) {
	await pb.send('/api/lockerkeeper/switch-team', { method: 'POST', body: { team } });
	// Never show the data of the old team under the name of the new one: load everything fresh.
	admin.data = null;
	treasury.loaded = false;
	await pb.collection('users').authRefresh({ expand: 'team' });
	await loadMyTeams();
}

/** Leave a team (the account and the other teams stay). */
export async function leaveTeam(t: MyTeam) {
	await pb.collection('memberships').delete(t.id);
	await pb.collection('users').authRefresh({ expand: 'team' });
	await loadMyTeams();
}
