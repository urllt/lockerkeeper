// Logins of the team (memberships) – only loaded for coaches (the server only allows coaches to list them).
import { errorMessage, pb } from './pb';
import { reload } from './admin-store.svelte';
import { auth } from './auth.svelte';
import { showToast } from './toast.svelte';
import type { Membership } from './types';

export const accounts = $state<{ list: Membership[]; inviteKey: string; error: string; loaded: boolean }>({
	list: [],
	inviteKey: '',
	error: '',
	loaded: false
});

export async function loadAccounts() {
	const teamId = auth.user?.team ?? '';
	try {
		const [list, invite] = await Promise.all([
			pb.collection('memberships').getFullList<Membership>({
				filter: pb.filter('team = {:team}', { team: teamId }),
				sort: 'name,email'
			}),
			pb.send<{ key: string }>('/api/lockerkeeper/invite-key', {})
		]);
		if ((auth.user?.team ?? '') !== teamId) return; // switched teams meanwhile
		Object.assign(accounts, { list, inviteKey: invite.key, error: '', loaded: true });
	} catch (e) {
		accounts.error = errorMessage(e);
	}
}

async function run(fn: () => Promise<unknown>) {
	try {
		await fn();
	} catch (e) {
		showToast(errorMessage(e));
	}
	await loadAccounts();
	await reload();
}

export const updateAccount = (a: Membership, body: Record<string, unknown>) =>
	run(async () => {
		await pb.collection('memberships').update(a.id, body);
		// Own login changed (e.g. linked to a name): refresh the session data.
		if (a.user === auth.user?.id) await pb.collection('users').authRefresh({ expand: 'team' });
	});

/** Removes a login from this team (a request: rejects it). The account itself stays for other teams. */
export const deleteAccount = (a: Membership) => run(() => pb.collection('memberships').delete(a.id));

export const renewInvite = () =>
	run(async () => {
		accounts.inviteKey = (await pb.send<{ key: string }>('/api/lockerkeeper/invite-key/renew', { method: 'POST' })).key;
	});
