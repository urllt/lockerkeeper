<script lang="ts">
	// Kasse on the public team link (only if the coach switched it on), with the same sub-tabs
	// as in the login area: Meine Übersicht (pick a name), Buchungen (only while the bookings are
	// shown temporarily), Strafen, Strafenkatalog, Beiträge.
	import { formatDate } from '../../format';
	import { rowsOf } from '../../checklist';
	import {
		categoryLabel,
		contributionKey,
		contributionPayments,
		contributionStatus,
		euro,
		euroSigned,
		fineRateLabel,
		isExempt,
		isMonetary,
		openPerMember,
		penaltyKindLabel,
		totals
	} from '../../treasury';
	import ContributionMatrix from '../ContributionMatrix.svelte';
	import type { PublicFund } from '../../team-data';
	import type { TeamData } from '../../team-data';

	let {
		data,
		fund,
		me,
		sub,
		onMe,
		memberName
	}: {
		data: TeamData;
		fund: PublicFund;
		me: string;
		sub: string;
		onMe: (id: string) => void;
		memberName: (id: string) => string;
	} = $props();

	const tabs = $derived(
		[
			{ id: 'meine', label: 'Meine Übersicht' },
			fund.ledger ? { id: 'buchungen', label: 'Buchungen' } : null,
			{ id: 'strafen', label: 'Strafen' },
			{ id: 'katalog', label: 'Strafenkatalog' },
			{ id: 'beitraege', label: 'Beiträge' }
		].filter((t) => t !== null)
	);
	const current = $derived(tabs.some((t) => t.id === sub) ? sub : 'meine');

	const rows = $derived(rowsOf(data.members));
	const payments = $derived(contributionPayments(fund.transactions));
	const sum = $derived(fund.ledger ? totals(fund.ledger) : null);
	const openMoney = $derived.by(() => {
		let total = 0;
		for (const v of openPerMember(data.members, fund.penalties, fund.contributions, fund.transactions).values()) total += v.penalties + v.contributions;
		return Math.round(total * 100) / 100;
	});
	const descriptionOf = (p: object) => ('description' in p && typeof p.description === 'string' ? p.description : '');

	// ---- Meine Übersicht ----
	const person = $derived(data.members.find((m) => m.id === me));
	const myOpenFines = $derived(fund.penalties.filter((p) => p.member === me));
	const myContributions = $derived(
		person
			? fund.contributions.map((c) => ({ c, exempt: isExempt(person, c.id), paid: payments.get(contributionKey(c.id, person.id)) }))
			: []
	);
	const myPayments = $derived(fund.ledger ? fund.ledger.filter((t) => t.member === me) : []);
	const myOpenMoney = $derived(
		myOpenFines.filter(isMonetary).reduce((s, p) => s + p.amount, 0) +
			myContributions.filter((x) => !x.exempt && !x.paid).reduce((s, x) => s + x.c.amount, 0)
	);

	// ---- Buchungen ----
	let ledgerLimit = $state(30);

	// ---- Strafen ----
	let showSettled = $state(false);
	const fines = $derived(
		showSettled && fund.settled
			? [...fund.penalties, ...fund.settled].sort((a, b) => b.date.localeCompare(a.date))
			: fund.penalties
	);
	const settledAt = (p: { done_at: string }) => p.done_at;
	const openByMember = $derived.by(() => {
		const money = openPerMember(data.members, fund.penalties, [], fund.transactions);
		const other = new Map<string, string[]>();
		for (const p of fund.penalties) if (!isMonetary(p)) other.set(p.member, [...(other.get(p.member) ?? []), p.title]);
		const ids = new Set([...[...money].filter(([, v]) => v.penalties > 0).map(([id]) => id), ...other.keys()]);
		return [...ids]
			.map((id) => ({ id, name: memberName(id), amount: money.get(id)?.penalties ?? 0, other: other.get(id) ?? [] }))
			.sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'de'));
	});

	// ---- Strafenkatalog ----
	const catalogue = $derived(
		(['money', 'other'] as const)
			.map((kind) => ({ kind, items: fund.penaltyTypes.filter((t) => (t.kind || 'money') === kind) }))
			.filter((g) => g.items.length)
	);

	// ---- Beiträge ----
	const contributionsOpen = $derived(
		fund.contributions.map((c) => ({ c, ...contributionStatus(c, data.members, payments) })).filter((x) => x.open.length)
	);
</script>

<div class="balance-grid">
	{#if sum}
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
	{/if}
	<div class="card">
		<div class="muted small">Noch offen</div>
		<div class="mid">{euro(openMoney)}</div>
	</div>
</div>

<div class="segmented" role="tablist">
	{#each tabs as t (t.id)}
		<a role="tab" href={`#kasse/${t.id}`} aria-selected={current === t.id} class:active={current === t.id}>{t.label}</a>
	{/each}
</div>

{#if current === 'meine'}
	<label class="field pick">
		Name
		<select value={me} onchange={(ev) => onMe(ev.currentTarget.value)}>
			<option value="">– Name wählen –</option>
			{#each rows as m (m.id)}<option value={m.id}>{m.name}</option>{/each}
		</select>
	</label>

	{#if person}
		<div class="card compact">
			<div class="totals">
				<div class:due={myOpenMoney > 0}>
					<div class="muted small">Muss noch zahlen</div>
					<div class="big">{euro(myOpenMoney)}</div>
				</div>
				{#if fund.ledger}
					<div>
						<div class="muted small">Bisher eingezahlt</div>
						<div class="big">{euro(myPayments.reduce((s, t) => s + t.amount, 0))}</div>
					</div>
				{/if}
			</div>

			<h3>Offene Strafen</h3>
			{#each myOpenFines as p (p.id)}
				<div class="line">
					<span>{p.title} <span class="muted small">· {formatDate(p.date)}</span></span>
					<strong class="what">{isMonetary(p) ? euro(p.amount) : descriptionOf(p) || penaltyKindLabel.other}</strong>
				</div>
			{:else}
				<p class="muted line">Keine</p>
			{/each}

			{#if myContributions.length}
				<h3>Beiträge</h3>
				{#each myContributions as x (x.c.id)}
					<div class="line">
						<span>{x.c.name} <span class="muted small">· {euro(x.c.amount)}{x.c.due ? ` · fällig bis ${formatDate(x.c.due)}` : ''}</span></span>
						{#if x.paid}
							<span class="badge ok">bezahlt {formatDate(x.paid.date)}</span>
						{:else if x.exempt}
							<span class="badge">befreit</span>
						{:else}
							<span class="badge due-badge">offen</span>
						{/if}
					</div>
				{/each}
			{/if}

			{#if fund.ledger}
				<h3>Zahlungen</h3>
				{#each myPayments as t (t.id)}
					<div class="line">
						<span>{t.description || categoryLabel[t.category]} <span class="muted small">· {formatDate(t.date)}</span></span>
						<strong>{euroSigned(t.amount)}</strong>
					</div>
				{:else}
					<p class="muted line">Keine</p>
				{/each}
			{/if}
		</div>
	{/if}
{:else if current === 'buchungen' && fund.ledger}
	<div class="card" style="overflow-x: auto">
		<table class="list">
			<thead><tr><th>Datum</th><th>Beschreibung</th><th>Name</th><th>Art</th><th class="amount">Betrag</th></tr></thead>
			<tbody>
				{#each fund.ledger.slice(0, ledgerLimit) as t (t.id)}
					<tr class:me={!!me && t.member === me}>
						<td class="nowrap">{formatDate(t.date)}</td>
						<td>{t.description || '–'}</td>
						<td>{t.member ? memberName(t.member) : ''}</td>
						<td><span class="badge">{categoryLabel[t.category]}</span></td>
						<td class="nowrap amount" class:negative={t.amount < 0}>{euroSigned(t.amount)}</td>
					</tr>
				{:else}
					<tr><td colspan="5" class="muted">Noch keine Buchungen.</td></tr>
				{/each}
			</tbody>
		</table>
	</div>
	{#if fund.ledger.length > ledgerLimit}
		<button onclick={() => (ledgerLimit += 50)}>Ältere Buchungen anzeigen ({fund.ledger.length - ledgerLimit})</button>
	{/if}
{:else if current === 'strafen'}
	{#if openByMember.length}
		<h2>Offen pro Person</h2>
		<div class="card">
			<p class="names">
				{#each openByMember as o, i (o.id)}<span class="nowrap" class:me={o.id === me}><strong>{o.name}</strong>
					{[o.amount > 0 ? euro(o.amount) : '', ...o.other].filter(Boolean).join(' + ')}</span>{i < openByMember.length - 1 ? ' · ' : ''}{/each}
			</p>
		</div>
	{/if}

	<div class="row between">
		<h2>{showSettled ? 'Alle Strafen' : 'Offene Strafen'}</h2>
		{#if fund.settled}
			<label class="check small"><input type="checkbox" bind:checked={showSettled} /> auch bezahlte / erledigte</label>
		{/if}
	</div>
	<div class="card" style="overflow-x: auto">
		<table class="list">
			<thead><tr><th>Datum</th><th>Name</th><th>Strafe</th><th>Betrag</th>{#if showSettled}<th>Status</th>{/if}</tr></thead>
			<tbody>
				{#each fines as p (p.id)}
					<tr class:me={p.member === me}>
						<td class="nowrap">{formatDate(p.date)}</td>
						<td>{memberName(p.member)}</td>
						<td>{p.title}</td>
						<td class:nowrap={isMonetary(p)} class:what={!isMonetary(p)}>
							{isMonetary(p) ? euro(p.amount) : descriptionOf(p) || penaltyKindLabel.other}
						</td>
						{#if showSettled}
							<td class="nowrap">
								{#if settledAt(p)}
									<span class="badge ok">{isMonetary(p) ? 'bezahlt' : 'erledigt'} {formatDate(settledAt(p))}</span>
								{:else}
									<span class="badge">offen</span>
								{/if}
							</td>
						{/if}
					</tr>
				{:else}
					<tr><td colspan="5" class="muted">Keine offenen Strafen.</td></tr>
				{/each}
			</tbody>
		</table>
	</div>
{:else if current === 'katalog'}
	{#each catalogue as g (g.kind)}
		<h2>{g.kind === 'money' ? 'Geldstrafen' : 'Sachstrafen'}</h2>
		<div class="card">
			{#each g.items as t (t.id)}
				<div class="line">
					<span>
						<strong>{t.name}</strong>
						{#if t.description}<span class="muted small desc">{t.description}</span>{/if}
					</span>
					{#if g.kind === 'money'}<strong class="nowrap">{fineRateLabel(t)}</strong>{/if}
				</div>
			{/each}
		</div>
	{:else}
		<p class="muted">Der Strafenkatalog ist leer.</p>
	{/each}
{:else if current === 'beitraege'}
	{#if contributionsOpen.length}
		<div class="fund-open">
			{#each contributionsOpen as x (x.c.id)}
				<div class="card">
					<h3>{x.c.name} <span class="muted small">({euro(x.c.amount)} pro Person)</span></h3>
					<div class="muted small">Noch offen ({x.open.length} von {x.total}):</div>
					<p class="names">{x.open.map((m) => m.name).join(', ')}</p>
				</div>
			{/each}
		</div>
	{/if}
	{#if fund.contributions.length}
		<ContributionMatrix members={data.members} {me} contributions={fund.contributions} transactions={fund.transactions} editable={false} onToggle={() => {}} onToggleExempt={() => {}} />
	{:else}
		<p class="muted">Keine Beiträge angelegt.</p>
	{/if}
{/if}

<style>
	.balance-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
		gap: 0.75rem;
	}
	.balance-grid .card {
		margin: 0;
	}
	.balance {
		border: 2px solid var(--accent);
	}
	.big {
		font-size: 1.6rem;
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
	.pick {
		max-width: 20rem;
		margin-bottom: 0.75rem;
	}
	.compact h3 {
		margin: 1rem 0 0.2rem;
		font-size: 0.8rem;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: var(--muted);
	}
	.totals {
		display: flex;
		flex-wrap: wrap;
		gap: 1.5rem;
	}
	.due .big {
		color: var(--danger);
	}
	.due-badge {
		background: color-mix(in srgb, var(--danger) 14%, transparent);
		color: var(--danger);
	}
	.line {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 0.75rem;
		padding: 0.4rem 0;
		border-bottom: 1px solid var(--line);
		margin: 0;
	}
	.line:last-child {
		border-bottom: none;
	}
	.what {
		text-align: right;
		max-width: 55%;
		white-space: pre-line;
	}
	.desc {
		display: block;
		white-space: pre-line;
	}
	.names {
		margin: 0;
		line-height: 1.8;
	}
	.names .me {
		background: var(--me);
		border-radius: 4px;
	}
	.fund-open {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
		gap: 0.75rem;
		margin-bottom: 1rem;
	}
	.fund-open .card {
		margin: 0;
	}
	.fund-open .names {
		margin-top: 0.35rem;
		line-height: 1.5;
	}
	table.list {
		width: 100%;
		border-collapse: collapse;
	}
	table.list td,
	table.list th {
		padding: 0.35rem 0.5rem;
		border-bottom: 1px solid var(--line);
		text-align: left;
	}
	table.list tr:last-child td {
		border-bottom: none;
	}
	table.list .amount {
		text-align: right;
	}
	td.what {
		text-align: left;
		max-width: 18rem;
	}
	tr.me td {
		background: var(--me);
		font-weight: 600;
	}
</style>
