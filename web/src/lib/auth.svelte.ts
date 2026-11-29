import { pb } from './pb';
import type { StaffUser } from './types';

/** Reactive view of the logged-in staff account (coach / treasurer). */
export const auth = $state<{ user: StaffUser | null }>({
	user: pb.authStore.isValid ? (pb.authStore.record as unknown as StaffUser) : null
});

pb.authStore.onChange(() => {
	auth.user = pb.authStore.isValid ? (pb.authStore.record as unknown as StaffUser) : null;
});

export async function login(email: string, password: string) {
	await pb.collection('users').authWithPassword(email, password);
}

export function logout() {
	pb.authStore.clear();
}

export const roleLabel = { coach: 'Trainer:in', treasurer: 'Kassenwart:in' } as const;
