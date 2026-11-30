import { pb } from './pb';
import type { StaffUser } from './types';

const current = () => (pb.authStore.isValid ? (pb.authStore.record as unknown as StaffUser) : null);

/**
 * Reactive view of the logged-in account. `roles` are the role ticks of the linked member
 * (set when the team data is loaded) – they alone decide what the account may do.
 */
export const auth = $state<{ user: StaffUser | null; roles: string[] }>({ user: current(), roles: [] });

pb.authStore.onChange(() => {
	auth.user = current();
});

// Renew the session on every visit: the 90-day session starts again, so people who use
// the app regularly never have to log in again. Only a rejected session logs out –
// being offline doesn't.
if (pb.authStore.isValid) {
	pb.collection('users')
		.authRefresh({ expand: 'team' })
		.catch((e) => {
			if ([401, 403, 404].includes(e?.status)) pb.authStore.clear();
		});
}

export async function login(email: string, password: string) {
	await pb.collection('users').authWithPassword(email, password, { expand: 'team' });
}

/** Step 1 of the e-mail code login: sends a 6-digit code, returns the id needed for step 2. */
export async function requestCode(email: string) {
	const res = await pb.collection('users').requestOTP(email);
	return res.otpId;
}

/** Step 2: log in with the code from the e-mail. */
export async function loginWithCode(otpId: string, code: string) {
	await pb.collection('users').authWithOTP(otpId, code.trim(), { expand: 'team' });
}

export function logout() {
	pb.authStore.clear();
}

/** Labels for the change log (who made a change). */
export const roleLabel: Record<string, string> = { player: 'Spieler', coach: 'Trainer', treasurer: 'Kassenwart' };

/** Trainer tick: may change everything (admin). Kassenwart tick: duties, events, team fund. */
export const isCoach = () => !!auth.user && auth.roles.includes('coach');
export const isStaff = () => !!auth.user && (auth.roles.includes('coach') || auth.roles.includes('treasurer'));

/** Short description of what the logged-in account may do. */
export const permissionText = () =>
	isCoach() ? 'Trainer – darf alles bearbeiten' : isStaff() ? 'Kassenwart – Dienste, Termine, Kasse' : 'Nur ansehen';

export function avatarUrl(user: StaffUser, size = '100x100') {
	return user.avatar ? pb.files.getURL(user, user.avatar, { thumb: size }) : '';
}
