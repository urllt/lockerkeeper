<script lang="ts">
	// Month overview: every event as a small chip; click opens it below.
	import { localTime, monthGrid } from '../events';
	import { toDate } from '../format';
	import type { TeamEvent } from '../types';

	let {
		events,
		selected = '',
		onSelect
	}: { events: TeamEvent[]; selected?: string; onSelect: (e: TeamEvent) => void } = $props();

	const today = new Date();
	let year = $state(today.getFullYear());
	let month = $state(today.getMonth());

	const weeks = $derived(monthGrid(year, month));
	const title = $derived(new Date(year, month, 1).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }));
	const byDay = $derived.by(() => {
		const map = new Map<string, TeamEvent[]>();
		for (const e of events) {
			const d = toDate(e.start);
			const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
			map.set(key, [...(map.get(key) ?? []), e]);
		}
		return map;
	});
	const keyOf = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
	const isToday = (d: Date) => keyOf(d) === keyOf(today);

	function shift(by: number) {
		const d = new Date(year, month + by, 1);
		year = d.getFullYear();
		month = d.getMonth();
	}
</script>

<div class="cal card">
	<div class="row between">
		<button class="small" onclick={() => shift(-1)} aria-label="Vorheriger Monat">‹</button>
		<strong>{title}</strong>
		<div class="row" style="gap: .3rem">
			<button class="small" onclick={() => ((year = today.getFullYear()), (month = today.getMonth()))}>Heute</button>
			<button class="small" onclick={() => shift(1)} aria-label="Nächster Monat">›</button>
		</div>
	</div>
	<div class="grid">
		{#each ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'] as d (d)}<div class="dow">{d}</div>{/each}
		{#each weeks as week, w (w)}
			{#each week as day, i (i)}
				<div class="day" class:empty={!day} class:today={day && isToday(day)}>
					{#if day}
						<span class="num">{day.getDate()}</span>
						{#each byDay.get(keyOf(day)) ?? [] as e (e.id)}
							<button class="chip kind-{e.kind}" class:sel={e.id === selected} onclick={() => onSelect(e)} title={e.title}>
								<span class="t">{localTime(e.start)}</span> <span class="label">{e.title}</span>
							</button>
						{/each}
					{/if}
				</div>
			{/each}
		{/each}
	</div>
</div>

<style>
	.cal {
		padding: 0.75rem;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		gap: 2px;
		margin-top: 0.6rem;
	}
	.dow {
		text-align: center;
		font-size: 0.75rem;
		color: var(--muted);
		padding: 0.2rem 0;
	}
	.day {
		min-height: 4.6rem;
		background: var(--bg);
		border-radius: 6px;
		padding: 0.2rem;
		display: flex;
		flex-direction: column;
		gap: 2px;
		overflow: hidden;
	}
	.day.empty {
		background: transparent;
	}
	.day.today .num {
		background: var(--accent-fill);
		color: #fff;
		border-radius: 999px;
		padding: 0 0.35rem;
	}
	.num {
		font-size: 0.75rem;
		align-self: flex-start;
		color: var(--muted);
	}
	.chip {
		display: block;
		width: 100%;
		text-align: left;
		font-size: 0.7rem;
		padding: 0.1rem 0.25rem;
		border-radius: 4px;
		border: none;
		background: var(--accent-soft);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.chip.kind-game {
		background: var(--game-soft);
		box-shadow: inset 3px 0 0 var(--game);
	}
	.chip.kind-training {
		background: var(--training-soft);
		box-shadow: inset 3px 0 0 var(--training);
	}
	.chip.sel {
		outline: 2px solid var(--accent);
	}
	.chip .t {
		font-weight: 600;
	}
	@media (max-width: 600px) {
		.day {
			min-height: 3.4rem;
		}
		.chip .label {
			display: none;
		}
	}
</style>
