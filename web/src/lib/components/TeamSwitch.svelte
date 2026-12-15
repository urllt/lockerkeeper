<script lang="ts">
	// Switch between the teams of the account – shown under the team name when there is more than one.
	import { auth } from '../auth.svelte';
	import { showToast } from '../toast.svelte';
	import { errorMessage } from '../pb';
	import { approvedTeams, switchTeam } from '../teams.svelte';

	/** label: "Team:" in front (off inside the profile panel, which has its own label). */
	let { label = true }: { label?: boolean } = $props();
	let busy = $state(false);
	const teams = $derived(approvedTeams());

	async function go(team: string, name: string) {
		if (team === auth.user?.team || busy) return;
		busy = true;
		try {
			await switchTeam(team);
			showToast(`Du bist jetzt in ${name}.`, 'info');
		} catch (e) {
			showToast(errorMessage(e));
		} finally {
			busy = false;
		}
	}
</script>

{#if teams.length > 1}
	<div class="team-switch" role="group" aria-label="Team wechseln">
		{#if label}<span class="muted small">Team:</span>{/if}
		{#each teams as t (t.team)}
			<button class="small" class:active={t.team === auth.user?.team} aria-pressed={t.team === auth.user?.team} disabled={busy}
				onclick={() => go(t.team, t.name)}>{t.name}</button>
		{/each}
	</div>
{/if}

<style>
	.team-switch {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.35rem;
		margin: 0.15rem 0 0.6rem;
	}
	button {
		border-radius: 999px;
	}
	button.active {
		background: var(--accent-fill);
		border-color: var(--accent-fill);
		color: #fff;
	}
</style>
