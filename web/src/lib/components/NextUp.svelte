<script lang="ts">
	// "Noch offen" per duty: the current round and an enumeration of who still has to wash.
	import { columnStatus, currentRound, indexChecks, rowsOf } from '../checklist';
	import type { TeamData } from '../team-data';

	let { data, me = '' }: { data: TeamData; me?: string } = $props();

	const rows = $derived(rowsOf(data.members));
	const index = $derived(indexChecks(data.checks));
	const summary = $derived(
		[...data.dutyTypes]
			.sort((a, b) => (a.sort || 0) - (b.sort || 0))
			.map((type) => {
				const round = currentRound(type, rows, data.checks, index);
				return { type, round, ...columnStatus({ type, round, label: '' }, rows, index) };
			})
	);
</script>

<div class="next">
	{#each summary as s (s.type.id)}
		<div class="card">
			<h3>{s.type.icon} {s.type.name} – Runde {s.round}</h3>
			{#if s.open.length}
				<div class="muted small">Noch offen ({s.open.length} von {s.total}):</div>
				<ol>
					{#each s.open as m (m.id)}
						<li class:me={m.id === me}>{m.name}</li>
					{/each}
				</ol>
			{:else}
				<p class="ok">Alle erledigt ✓</p>
			{/if}
		</div>
	{/each}
</div>

<style>
	.next {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
		gap: 0.75rem;
		margin-bottom: 1rem;
	}
	.next .card {
		margin: 0;
	}
	ol {
		margin: 0.4rem 0 0;
		padding-left: 1.5rem;
		columns: 2;
		column-gap: 1.5rem;
	}
	li {
		padding: 0.1rem 0;
	}
	li.me {
		font-weight: 700;
		background: var(--me);
		border-radius: 4px;
	}
	.ok {
		color: var(--ok);
		margin: 0.4rem 0 0;
		font-weight: 600;
	}
</style>
