// Login accounts of the team – only loaded for coaches (the server only allows coaches to list them).
import { errorMessage, pb } from './pb';
import { reload } from './admin-store.svelte';
import { auth } from './auth.svelte';
import { showToast } from './toast.svelte';
import type { StaffUser } from './types';

export const accounts = $state<{ list: StaffUser[]; inviteKey: string; error: string; loaded: boolean }>({
	list: [],
	inviteKey: '',
	error: '',
	loaded: false
});

export async function loadAccounts() {
	try {
		const [list, invite] = await Promise.all([
			pb.collection('users').getFullList<StaffUser>({ sort: 'name,email' }),
			pb.send<{ key: string }>('/api/lockerkeeper/invite-key', {})
		]);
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

export const updateAccount = (a: StaffUser, body: Record<string, unknown>) =>
	run(async () => {
		await pb.collection('users').update(a.id, body);
		// Own account changed (e.g. linked to a name): refresh the session data.
		if (a.id === auth.user?.id) await pb.collection('users').authRefresh({ expand: 'team' });
	});

export const deleteAccount = (a: StaffUser) => run(() => pb.collection('users').delete(a.id));

export const renewInvite = () =>
	run(async () => {
		accounts.inviteKey = (await pb.send<{ key: string }>('/api/lockerkeeper/invite-key/renew', { method: 'POST' })).key;
	});
