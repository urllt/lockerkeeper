<script lang="ts">
	// "Meine Übersicht": only my own fines, contributions and payments.
	import { auth } from '#lib/auth.svelte.ts';
	import { admin } from '#lib/admin-store.svelte.ts';
	import { treasury } from '#lib/treasury-store.svelte.ts';
	import {
		categoryLabel,
		contributionKey,
		contributionPayments,
		euro,
		euroSigned,
		isExempt,
		isMonetary,
		penaltyKindLabel,
		penaltyPayments
	} from '#lib/treasury.ts';
	import { formatDate } from '#lib/format.ts';

	const data = $derived(admin.data!);
	const me = $derived(data.members.find((m) => m.id === auth.user?.member));
	const paidPenalties = $derived(penaltyPayments(treasury.transactions));
	const paidContributions = $derived(contributionPayments(treasury.transactions));

	const myPenalties = $derived(me ? treasury.penalties.filter((p) => p.member === me.id) : []);
	const openFines = $derived(myPenalties.filter((p) => (isMonetary(p) ? !paidPenalties.has(p.id) : !p.done_at)));
	const myContributions = $derived(
		me
			? treasury.contributions.map((c) => ({
					c,
					exempt: isExempt(me, c.id),
					paid: paidContributions.get(contributionKey(c.id, me.id))
				}))
			: []
	);
	const myPayments = $derived(me ? treasury.transactions.filter((t) => t.member === me.id) : []);

	const openMoney = $derived(
		openFines.filter(isMonetary).reduce((s, p) => s + p.amount, 0) +
			myContributions.filter((x) => !x.exempt && !x.paid).reduce((s, x) => s + x.c.amount, 0)
	);
	const paidTotal = $derived(myPayments.reduce((s, t) => s + t.amount, 0));
</script>

{#if !me}
	<p class="notice">
		Dein Konto ist noch mit keinem Namen in der Mitgliederliste verknüpft. Der Trainer kann das im Tab „Mitglieder“
		erledigen – danach siehst du hier deine Strafen und Beiträge.
	</p>
{:else}
	<div class="balance-grid">
		<div class="card" class:due={openMoney > 0}>
			<div class="muted small">Ich muss noch zahlen</div>
			<div class="big">{euro(openMoney)}</div>
		</div>
		<div class="card">
			<div class="muted small">Bisher eingezahlt</div>
			<div class="big">{euro(paidTotal)}</div>
		</div>
	</div>

	<h2>Meine offenen Strafen</h2>
	<div class="card">
		{#each openFines as p (p.id)}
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
			<p class="muted" style="margin: 0">Keine offenen Strafen. 🎉</p>
		{/each}
	</div>

	<h2>Meine Beiträge</h2>
	<div class="card">
		{#each myContributions as x (x.c.id)}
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
		{#each myPayments as t (t.id)}
			<div class="row between line">
				<span>{t.description || categoryLabel[t.category]} <span class="muted small">· {formatDate(t.date)}</span></span>
				<strong>{euroSigned(t.amount)}</strong>
			</div>
		{:else}
			<p class="muted" style="margin: 0">Noch keine Zahlungen.</p>
		{/each}
	</div>

	{#if myPenalties.length > openFines.length}
		<p class="muted small">Erledigte und bezahlte Strafen findest du im Tab „Strafen“ (Häkchen „auch bezahlte / erledigte“).</p>
	{/if}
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
		background: #fdecea;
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
	.line {
		padding: 0.45rem 0;
		border-bottom: 1px solid var(--line);
	}
	.line:last-child {
		border-bottom: none;
	}
</style>
