<script lang="ts">
	// "Meine Übersicht": only my own fines, contributions and payments.
	import { auth } from '#lib/auth.svelte.ts';
	import { admin } from '#lib/admin-store.svelte.ts';
	import { treasury } from '#lib/treasury-store.svelte.ts';
	import { categoryLabel, euro, euroSigned, isMonetary, memberOverview, penaltyKindLabel } from '#lib/treasury.ts';
	import { formatDate } from '#lib/format.ts';

	const data = $derived(admin.data!);
	const me = $derived(data.members.find((m) => m.id === auth.user?.member));
	const overview = $derived(me ? memberOverview(me, treasury, treasury.transactions) : null);
</script>

{#if !overview}
	<p class="notice">
		Dein Konto ist noch mit keinem Namen in der Mitgliederliste verknüpft. Der Trainer kann das im Tab „Mitglieder“
		erledigen – danach siehst du hier deine Strafen und Beiträge.
	</p>
{:else}
	<div class="balance-grid">
		<div class="card" class:due={overview.openMoney > 0}>
			<div class="muted small">Ich muss noch zahlen</div>
			<div class="big">{euro(overview.openMoney)}</div>
		</div>
		<div class="card">
			<div class="muted small">Bisher eingezahlt</div>
			<div class="big">{euro(overview.paidTotal)}</div>
		</div>
	</div>

	<h2>Meine offenen Strafen</h2>
	<div class="card">
		{#each overview.openFines as p (p.id)}
			{@const description = treasury.penaltyTypes.find((t) => t.id === p.penalty_type)?.description ?? ''}
			<div class="row between line">
				<span>
					{p.title} <span class="muted small">· {formatDate(p.date)}</span>
					{#if isMonetary(p) && description}<span class="muted small desc">{description}</span>{/if}
				</span>
				<!-- Money: the amount. Non-monetary: what has to be done. -->
				<strong class="what">{isMonetary(p) ? euro(p.amount) : description || penaltyKindLabel.other}</strong>
			</div>
		{:else}
			<p class="muted" style="margin: 0">Keine offenen Strafen. Alles bezahlt.</p>
		{/each}
	</div>

	<h2>Meine Beiträge</h2>
	<div class="card">
		{#each overview.contributions as x (x.c.id)}
			<div class="row between line">
				<span>{x.c.name} <span class="muted small">· {euro(x.c.amount)}{x.c.due ? ` · fällig bis ${formatDate(x.c.due)}` : ''}</span></span>
				{#if x.paid}
					<span class="badge ok">bezahlt {formatDate(x.paid.date)}</span>
				{:else if x.exempt}
					<span class="badge">befreit</span>
				{:else}
					<span class="badge due-badge">offen</span>
				{/if}
			</div>
		{:else}
			<p class="muted" style="margin: 0">Keine Beiträge angelegt.</p>
		{/each}
	</div>

	<h2>Meine Zahlungen</h2>
	<div class="card">
		{#each overview.payments as t (t.id)}
			<div class="row between line">
				<span>{t.description || categoryLabel[t.category]} <span class="muted small">· {formatDate(t.date)}</span></span>
				<strong>{euroSigned(t.amount)}</strong>
			</div>
		{:else}
			<p class="muted" style="margin: 0">Noch keine Zahlungen.</p>
		{/each}
	</div>

{/if}

<style>
	.balance-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
		gap: 0.75rem;
	}
	.balance-grid .card {
		margin: 0;
	}
	.big {
		font-size: 1.6rem;
		font-weight: 700;
	}
	.due {
		border: 2px solid var(--danger);
	}
	.due-badge {
		background: color-mix(in srgb, var(--danger) 14%, transparent);
		color: var(--danger);
	}
	.desc {
		display: block;
		white-space: pre-line;
	}
	.what {
		text-align: right;
		max-width: 55%;
		white-space: pre-line;
	}
	/* Text on the left (wraps if long), amount or badge always on the right of the first line. */
	.line {
		padding: 0.45rem 0;
		border-bottom: 1px solid var(--line);
		flex-wrap: nowrap;
		align-items: baseline;
	}
	.line > :first-child {
		flex: 1 1 auto;
		min-width: 0;
	}
	.line > :last-child {
		flex: none;
	}
	.line:last-child {
		border-bottom: none;
	}
</style>
