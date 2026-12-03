<script lang="ts">
	// Team fund: balance on top, sub-tabs for transactions, fines and contributions.
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { admin } from '#lib/admin-store.svelte.ts';
	import { canViewTreasury, isTreasurer, reloadTreasury, treasury } from '#lib/treasury-store.svelte.ts';
	import { euro, openTotals, privateTotals, totals } from '#lib/treasury.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	$effect(() => {
		if (canViewTreasury()) reloadTreasury();
	});

	const sum = $derived(totals(treasury.transactions));
	const hidden = $derived(privateTotals(treasury.transactions));
	const open = $derived(
		openTotals(admin.data?.members ?? [], treasury.penalties, treasury.contributions, treasury.transactions)
	);

	const tabs = [
		{ href: resolve('/admin/kasse/meine'), label: 'Meine Übersicht' },
		{ href: resolve('/admin/kasse'), label: 'Buchungen' },
		{ href: resolve('/admin/kasse/strafen'), label: 'Strafen' },
		{ href: resolve('/admin/kasse/katalog'), label: 'Strafenkatalog' },
		{ href: resolve('/admin/kasse/beitraege'), label: 'Beiträge' }
	];
</script>

{#if !canViewTreasury()}
	<p class="notice">Bitte melde dich an, um die Kasse zu sehen.</p>
{:else}
	<div class="balance-grid">
		<div class="card balance">
			<div class="muted small">Kassenstand</div>
			<div class="big" class:negative={sum.balance < 0}>{euro(sum.balance)}</div>
			{#if isTreasurer() && hidden.count}
				<div class="muted small">
					inkl. {hidden.count} vertrauliche Buchung{hidden.count === 1 ? '' : 'en'} – alle anderen sehen
					{euro(sum.balance - hidden.sum)}
				</div>
			{/if}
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
				{t.label}
			</a>
		{/each}
	</div>

	{#if treasury.error}<p class="error">⚠️ {treasury.error}</p>{/if}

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
	.segmented a {
		white-space: nowrap;
		padding: 0.45rem 1.1rem;
		border-radius: 7px;
		color: var(--muted);
		text-decoration: none;
	}
	.segmented a.active {
		background: var(--accent);
		color: #fff;
	}
</style>
