import { auth } from './auth.svelte';
import { errorMessage } from './pb';
import { loadTeamData, type TeamData } from './team-data';
import { showToast } from './toast.svelte';

/** Team data for the admin area, shared by all admin pages. */
export const admin = $state<{ data: TeamData | null; error: string; loading: boolean }>({
	data: null,
	error: '',
	loading: false
});

export async function reload() {
	if (!auth.user) return;
	// Not (yet) approved in any team: nothing to load (the layout explains what to do).
	if (!auth.user.team) {
		admin.data = null;
		auth.roles = [];
		return;
	}
	admin.loading = true;
	const teamId = auth.user.team;
	try {
		const data = await loadTeamData({ teamId });
		// Switched to another team meanwhile: this answer is for the old one – drop it.
		if (auth.user?.team !== teamId) return;
		admin.data = data;
		admin.error = '';
		// The role ticks of my own entry decide what I may do in the app.
		auth.roles = admin.data?.members.find((m) => m.id === auth.user?.member)?.roles ?? [];
	} catch (e) {
		admin.error = errorMessage(e);
	} finally {
		if (auth.user?.team === teamId) admin.loading = false;
	}
}

/** Runs an action, shows errors as a pop-up, reloads data afterwards. Returns true on success. */
export async function act(fn: () => Promise<unknown>): Promise<boolean> {
	let ok = true;
	try {
		await fn();
	} catch (e) {
		ok = false;
		showToast(errorMessage(e));
	}
	await reload();
	return ok;
}

/** Runs an action without a full reload (the caller updates `admin.data` itself). */
export async function quick<T>(fn: () => Promise<T>): Promise<T | undefined> {
	try {
		return await fn();
	} catch (e) {
		showToast(errorMessage(e));
		await reload();
	}
}
