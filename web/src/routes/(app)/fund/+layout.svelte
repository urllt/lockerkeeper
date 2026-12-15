<script lang="ts">
	// Team fund: balance on top, sub-tabs for transactions, fines and contributions.
	import { CircleAlert } from '@lucide/svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { admin } from '#lib/admin-store.svelte.ts';
	import { canViewTreasury, reloadTreasury, treasury } from '#lib/treasury-store.svelte.ts';
	import { euro, openTotals, totals } from '#lib/treasury.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	$effect(() => {
		if (canViewTreasury()) reloadTreasury();
	});

	const sum = $derived(totals(treasury.transactions));
	const open = $derived(
		openTotals(admin.data?.members ?? [], treasury.penalties, treasury.contributions, treasury.transactions)
	);

	const tabs = [
		{ href: resolve('/(app)/fund'), label: 'Meine Übersicht', short: 'Übersicht' },
		{ href: resolve('/(app)/fund/transactions'), label: 'Buchungen' },
		{ href: resolve('/(app)/fund/penalties'), label: 'Strafen' },
		{ href: resolve('/(app)/fund/catalog'), label: 'Strafenkatalog', short: 'Katalog' },
		{ href: resolve('/(app)/fund/contributions'), label: 'Beiträge' }
	];
</script>

{#if !canViewTreasury()}
	<p class="notice">Bitte melde dich an, um die Kasse zu sehen.</p>
{:else}
	<div class="balance-grid">
		<div class="card balance">
			<div class="muted small">Kassenstand</div>
			<div class="big" class:negative={sum.balance < 0}>{euro(sum.balance)}</div>
		</div>
		<div class="card">
			<div class="muted small">Einnahmen</div>
			<div class="mid positive">{euro(sum.income)}</div>
		</div>
		<div class="card">
			<div class="muted small">Ausgaben</div>
			<div class="mid negative">{euro(sum.expenses)}</div>
		</div>
		<div class="card">
			<div class="muted small">Noch offen</div>
			<div class="mid">{euro(open.penalties + open.contributions)}</div>
			<div class="muted small">Strafen {euro(open.penalties)} · Beiträge {euro(open.contributions)}</div>
		</div>
	</div>

	<div class="segmented" role="tablist">
		{#each tabs as t (t.href)}
			<a role="tab" aria-selected={page.url.pathname === t.href} class:active={page.url.pathname === t.href} href={t.href}>
				{#if t.short}<span class="label-long">{t.label}</span><span class="label-short">{t.short}</span>{:else}{t.label}{/if}
			</a>
		{/each}
	</div>

	{#if treasury.error}<p class="error"><CircleAlert size={16} /> {treasury.error}</p>{/if}

	{#if treasury.loaded}
		{@render children()}
	{:else}
		<p class="muted">Lade …</p>
	{/if}
{/if}

<style>
	.balance-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
		gap: 0.75rem;
	}
	.balance-grid .card {
		margin: 0;
	}
	.balance {
		border: 2px solid var(--accent);
	}
	.big {
		font-size: 1.8rem;
		font-weight: 700;
	}
	.mid {
		font-size: 1.25rem;
		font-weight: 600;
	}
	.positive {
		color: var(--ok);
	}
	.negative {
		color: var(--danger);
	}
</style>
