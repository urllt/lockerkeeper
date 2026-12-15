<script lang="ts">
	// Fines overview: totals, per person and the most frequent fines of the period.
	import { CircleAlert } from '@lucide/svelte';
	import { admin } from '#lib/admin-store.svelte.ts';
	import { auth } from '#lib/auth.svelte.ts';
	import { reloadTreasury, treasury } from '#lib/treasury-store.svelte.ts';
	import { euro } from '#lib/treasury.ts';
	import { fines, periodStart, type FineRow } from '#lib/stats.ts';
	import { statsFilter } from '#lib/stats-filter.svelte.ts';

	const data = $derived(admin.data!);
	$effect(() => {
		void data.team.id;
		reloadTreasury();
	});

	const stats = $derived(
		fines(treasury.penalties, data.members, treasury.transactions, { from: periodStart(statsFilter.period, new Date()), types: treasury.penaltyTypes })
	);
	const me = $derived(auth.user?.member ?? '');
	const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
	const times = (n: number) => plural(n, 'Strafe', 'Strafen');
	const others = (n: number) => plural(n, 'Sachstrafe', 'Sachstrafen');
	const details = (r: FineRow) =>
		[times(r.count) + (r.other && r.money ? ` (davon ${others(r.other)})` : ''), r.otherOpen && `${others(r.otherOpen)} offen`].filter(Boolean).join(' · ');
</script>

{#if treasury.error}<p class="error"><CircleAlert size={16} /> {treasury.error}</p>{/if}

{#if !treasury.loaded}
	<p class="muted">Lade …</p>
{:else if !stats.total.count}
	<p class="muted">Im gewählten Zeitraum gab es keine Strafen. 🎉</p>
{:else}
	<div class="kpis">
		<div class="card">
			<div class="muted small">Strafen</div>
			<div class="mid">{stats.total.count}</div>
			{#if stats.total.other}<div class="muted small">davon {others(stats.total.other)}</div>{/if}
		</div>
		<div class="card">
			<div class="muted small">Summe</div>
			<div class="mid">{euro(stats.total.money)}</div>
		</div>
		<div class="card">
			<div class="muted small">Davon offen</div>
			<div class="mid" class:negative={stats.total.open > 0}>{euro(stats.total.open)}</div>
			{#if stats.total.otherOpen}<div class="muted small">dazu {others(stats.total.otherOpen)}</div>{/if}
		</div>
	</div>

	<h2>Pro Person</h2>
	<div class="card list">
		{#each stats.rows as r (r.member.id)}
			<div class="row-item" class:me={r.member.id === me}>
				<div class="top">
					<span class="name">{r.member.name}</span>
					<span class="sum">{r.money ? euro(r.money) : others(r.other)}</span>
				</div>
				<div class="muted small">
					{details(r)}{#if r.open > 0}{' · '}<span class="negative">offen {euro(r.open)}</span>{/if}
				</div>
			</div>
		{/each}
	</div>

	<h2>Häufigste Strafen</h2>
	<div class="card list">
		{#each stats.types as t (t.title)}
			<div class="row-item">
				<div class="top">
					<span class="name">{t.title}</span>
					<span class="sum">{t.count}×</span>
				</div>
				{#if t.money}<div class="muted small">zusammen {euro(t.money)}</div>{/if}
			</div>
		{/each}
	</div>
{/if}

<style>
	.kpis {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
		gap: 0.75rem;
	}
	.kpis .card {
		margin: 0;
	}
	.mid {
		font-size: 1.25rem;
		font-weight: 600;
	}
	.negative {
		color: var(--danger);
	}
	.list {
		padding: 0.25rem 1rem;
	}
	.row-item {
		padding: 0.55rem 0;
		border-bottom: 1px solid var(--line);
	}
	.row-item:last-child {
		border-bottom: 0;
	}
	.row-item.me .name {
		font-weight: 700;
	}
	.top {
		display: flex;
		justify-content: space-between;
		gap: 0.5rem;
	}
	.name {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.sum {
		font-weight: 600;
		white-space: nowrap;
	}
</style>
