import { auth } from './auth.svelte';
import { errorMessage } from './pb';
import { loadTeamData, type TeamData } from './team-data';

/** Team data for the admin area, shared by all admin pages. */
export const admin = $state<{ data: TeamData | null; error: string; loading: boolean }>({
	data: null,
	error: '',
	loading: false
});

export async function reload() {
	if (!auth.user) return;
	admin.loading = true;
	try {
		admin.data = await loadTeamData({ teamId: auth.user.team });
		admin.error = '';
	} catch (e) {
		admin.error = errorMessage(e);
	} finally {
		admin.loading = false;
	}
}

/** Runs an action, shows errors, reloads data afterwards. */
export async function act(fn: () => Promise<unknown>) {
	try {
		await fn();
		admin.error = '';
	} catch (e) {
		admin.error = errorMessage(e);
	}
	await reload();
}

/** Runs an action without a full reload (the caller updates `admin.data` itself). */
export async function quick<T>(fn: () => Promise<T>): Promise<T | undefined> {
	try {
		const result = await fn();
		admin.error = '';
		return result;
	} catch (e) {
		admin.error = errorMessage(e);
		await reload();
	}
}
