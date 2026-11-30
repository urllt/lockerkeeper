import { pb } from './pb';
import type { StaffUser } from './types';

const current = () => (pb.authStore.isValid ? (pb.authStore.record as unknown as StaffUser) : null);

/** Reactive view of the logged-in account (player, treasurer or coach). */
export const auth = $state<{ user: StaffUser | null }>({ user: current() });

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

/** Permission labels (what an account may do). */
export const roleLabel: Record<string, string> = { player: 'Spieler', coach: 'Trainer', treasurer: 'Kassenwart' };

/** Coach and treasurer can change team data; only the coach manages accounts. */
export const isStaff = () => auth.user?.role === 'coach' || auth.user?.role === 'treasurer';
export const isCoach = () => auth.user?.role === 'coach';

export function avatarUrl(user: StaffUser, size = '100x100') {
	return user.avatar ? pb.files.getURL(user, user.avatar, { thumb: size }) : '';
}
