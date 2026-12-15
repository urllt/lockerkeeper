<script lang="ts">
	// Statistics for the whole team: participation (/stats) and fines (/stats/penalties).
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { PERIODS } from '#lib/stats.ts';
	import { statsFilter } from '#lib/stats-filter.svelte.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	const tabs = [
		{ href: resolve('/(app)/stats'), label: 'Beteiligung' },
		{ href: resolve('/(app)/stats/penalties'), label: 'Strafen' }
	];
</script>

<div class="head">
	<div class="segmented" role="tablist">
		{#each tabs as t (t.href)}
			<a role="tab" href={t.href} aria-selected={page.url.pathname === t.href} class:active={page.url.pathname === t.href} data-sveltekit-noscroll>{t.label}</a>
		{/each}
	</div>
	<label class="filter small">
		Zeitraum
		<select bind:value={statsFilter.period}>
			{#each PERIODS as p (p.id)}<option value={p.id}>{p.label}</option>{/each}
		</select>
	</label>
</div>

{@render children()}

<style>
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem 1rem;
		margin-bottom: 0.75rem;
	}
	.head .segmented {
		margin: 0;
	}
	.filter {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		color: var(--muted);
	}
</style>
