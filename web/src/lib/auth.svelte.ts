import { pb } from './pb';
import type { StaffUser } from './types';

const current = () => (pb.authStore.isValid ? (pb.authStore.record as unknown as StaffUser) : null);

/** Reactive view of the logged-in staff account (coach / treasurer). */
export const auth = $state<{ user: StaffUser | null }>({ user: current() });

pb.authStore.onChange(() => {
	auth.user = current();
});

// Refresh the session on start: renews the token and loads the latest profile + team name.
if (pb.authStore.isValid) {
	pb.collection('users')
		.authRefresh({ expand: 'team' })
		.catch(() => pb.authStore.clear());
}

export async function login(email: string, password: string) {
	await pb.collection('users').authWithPassword(email, password, { expand: 'team' });
}

export function logout() {
	pb.authStore.clear();
}

export const roleLabel: Record<string, string> = { coach: 'Trainer:in', treasurer: 'Kassenwart:in' };

export function avatarUrl(user: StaffUser, size = '100x100') {
	return user.avatar ? pb.files.getURL(user, user.avatar, { thumb: size }) : '';
}
