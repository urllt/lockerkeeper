import { auth } from './auth.svelte';
import { errorMessage, pb } from './pb';
import { showToast } from './toast.svelte';
import type { Contribution, Penalty, PenaltyType, Transaction } from './types';

/** Team fund data – visible to every approved account of the team. */
export const treasury = $state<{
	penaltyTypes: PenaltyType[];
	penalties: Penalty[];
	contributions: Contribution[];
	transactions: Transaction[];
	loaded: boolean;
	error: string;
}>({ penaltyTypes: [], penalties: [], contributions: [], transactions: [], loaded: false, error: '' });

/** Everybody in the team sees the whole team fund; only coach and treasurer change it. */
export const canViewTreasury = () => !!auth.user;
export const canManageTreasury = () => !!auth.user && (auth.roles.includes('coach') || auth.roles.includes('treasurer'));
/** Only the Kassenwart tick allows confidential bookings – coaches without it don't see them. */
export const isTreasurer = () => !!auth.user && auth.roles.includes('treasurer');

export async function reloadTreasury() {
	if (!auth.user) return;
	const filter = pb.filter('team = {:team}', { team: auth.user.team });
	try {
		const [penaltyTypes, penalties, contributions, transactions] = await Promise.all([
			pb.collection('penalty_types').getFullList<PenaltyType>({ filter, sort: 'name' }),
			pb.collection('penalties').getFullList<Penalty>({ filter, sort: '-date,-created' }),
			pb.collection('contributions').getFullList<Contribution>({ filter, sort: 'due,created' }),
			pb.collection('transactions').getFullList<Transaction>({ filter, sort: '-date,-created' })
		]);
		Object.assign(treasury, { penaltyTypes, penalties, contributions, transactions, loaded: true, error: '' });
	} catch (e) {
		treasury.error = errorMessage(e);
	}
}

/** Runs a change and reloads the team fund afterwards (errors are shown in the Kasse tab). */
export async function treasuryAct(fn: () => Promise<unknown>): Promise<boolean> {
	let ok = true;
	try {
		await fn();
	} catch (e) {
		ok = false;
		showToast(errorMessage(e));
	}
	await reloadTreasury();
	return ok;
}

/** Today as PocketBase date (noon UTC, so the day never shifts with time zones). */
export const todayPb = () => new Date().toISOString().slice(0, 10) + ' 12:00:00.000Z';
export const dateInputToPb = (date: string) => `${date} 12:00:00.000Z`;
