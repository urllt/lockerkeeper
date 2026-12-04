<script lang="ts">
	// "Noch offen" per duty: the current round prominently, later rounds (2, 3, …) smaller
	// and greyed out, so it is easy to see who is next and who comes after that.
	import { columnStatus, currentRound, indexChecks, roundCount, rowsOf } from '../checklist';
	import type { TeamData } from '../team-data';

	let { data, me = '' }: { data: TeamData; me?: string } = $props();

	const rows = $derived(rowsOf(data.members));
	const index = $derived(indexChecks(data.checks));
	const summary = $derived(
		[...data.dutyTypes]
			.sort((a, b) => (a.sort || 0) - (b.sort || 0))
			.map((type) => {
				const first = currentRound(type, rows, data.checks, index);
				const last = roundCount(type, data.checks);
				const rounds = [];
				for (let round = first; round <= last; round++) {
					const s = columnStatus({ type, round, label: '' }, rows, index);
					if (s.open.length || round === first) rounds.push({ round, ...s });
				}
				return { type, rounds };
			})
	);
</script>

<div class="next">
	{#each summary as s (s.type.id)}
		<div class="card">
			<h3>{s.type.icon} {s.type.name}</h3>
			{#each s.rounds as r, i (r.round)}
				<div class="round" class:later={i > 0}>
					<div class="label">
						<span class="badge" class:current={i === 0}>Runde {r.round}</span>
						{#if r.open.length}
							<span class="muted small count">{r.open.length} / {r.total} offen</span>
						{/if}
					</div>
					{#if r.open.length}
						<p class="names">
							{#each r.open as m, j (m.id)}<span class:me={m.id === me}>{m.name}</span>{j < r.open.length - 1 ? ', ' : ''}{/each}
						</p>
					{:else}
						<p class="ok">Alle erledigt</p>
					{/if}
				</div>
			{/each}
		</div>
	{/each}
</div>

<style>
	.next {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
		gap: 0.75rem;
		margin-bottom: 1rem;
	}
	.next .card {
		margin: 0;
		border-top: 3px solid var(--accent-fill);
	}
	.count {
		font-variant-numeric: tabular-nums;
	}
	.round + .round {
		margin-top: 0.6rem;
		padding-top: 0.6rem;
		border-top: 1px dashed var(--line);
	}
	.label {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	.badge {
		text-transform: uppercase;
		letter-spacing: 0.04em;
		font-size: 0.68rem;
	}
	.badge.current {
		background: var(--accent-fill);
		color: #fff;
	}
	.names {
		margin: 0.3rem 0 0;
		line-height: 1.6;
		font-size: 1.05rem;
		font-weight: 500;
	}
	/* Later rounds: smaller and greyed out – current round first. */
	.later .names {
		font-size: 0.875rem;
		font-weight: 400;
		color: var(--muted);
	}
	.names .me {
		font-weight: 700;
		background: var(--me);
		border-radius: 4px;
		color: var(--text);
	}
	.ok {
		color: var(--ok);
		margin: 0.3rem 0 0;
		font-weight: 600;
	}
</style>
