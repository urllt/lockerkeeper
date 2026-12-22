<script lang="ts">
	// Kasse on the public team link (only if the coach switched it on), with the same sub-tabs
	// as in the login area: Meine Übersicht (pick a name), Buchungen (only while the bookings are
	// shown temporarily), Strafen, Strafenkatalog, Beiträge.
	import { formatDate } from '../../format';
	import { rowsOf } from '../../checklist';
	import {
		categoryLabel,
		contributionPayments,
		contributionStatus,
		euro,
		euroSigned,
		fineRateLabel,
		isMonetary,
		memberOverview,
		fineWhat,
		openFinesByMember,
		openTotals,
		penaltyKindLabel,
		totals
	} from '../../treasury';
	import ContributionMatrix from '../ContributionMatrix.svelte';
	import type { PublicFund, TeamData } from '../../team-data';

	let {
		data,
		fund,
		me,
		sub,
		view,
		onMe,
		memberName
	}: {
		data: TeamData;
		fund: PublicFund;
		me: string;
		/** "" (overview), "transactions", "penalties", "catalog" or "contributions" */
		sub: string;
		/** Address of a view of the team link, e.g. view('fund/penalties') */
		view: (v: string) => string;
		onMe: (id: string) => void;
		memberName: (id: string) => string;
	} = $props();

	const tabs = $derived(
		[
			{ id: '', label: 'Meine Übersicht', short: 'Übersicht' },
			fund.ledger ? { id: 'transactions', label: 'Buchungen', short: '' } : null,
			{ id: 'penalties', label: 'Strafen', short: '' },
			{ id: 'catalog', label: 'Strafenkatalog', short: 'Katalog' },
			{ id: 'contributions', label: 'Beiträge', short: '' }
		].filter((t) => t !== null)
	);
	const current = $derived(tabs.some((t) => t.id === sub) ? sub : '');

	const rows = $derived(rowsOf(data.members));
	const payments = $derived(contributionPayments(fund.transactions));
	const sum = $derived(fund.ledger ? totals(fund.ledger) : null);
	const open = $derived(openTotals(data.members, fund.penalties, fund.contributions, fund.transactions));

	// ---- Meine Übersicht ----
	const person = $derived(data.members.find((m) => m.id === me));
	const overview = $derived(person ? memberOverview(person, fund, fund.ledger ?? []) : null);

	// ---- Buchungen ----
	let ledgerLimit = $state(30);

	// ---- Strafen ----
	let showSettled = $state(false);
	const fines = $derived(
		showSettled && fund.settled
			? [...fund.penalties, ...fund.settled].sort((a, b) => b.date.localeCompare(a.date))
			: fund.penalties
	);
	// Non-monetary fines by what has to be done ("Kasten Bier"), like in the table.
	const openByMember = $derived(openFinesByMember(data.members, fund.penalties, fund.transactions, (p) => fineWhat(p.title, p.description)));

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
		<div class="mid">{euro(open.penalties + open.contributions)}</div>
	</div>
</div>

<div class="segmented" role="tablist">
	{#each tabs as t (t.id)}
		<a role="tab" href={view(t.id ? `fund/${t.id}` : 'fund')} data-sveltekit-noscroll aria-selected={current === t.id} class:active={current === t.id}>
			{#if t.short}<span class="label-long">{t.label}</span><span class="label-short">{t.short}</span>{:else}{t.label}{/if}
		</a>
	{/each}
</div>

{#if current === ''}
	<label class="field pick">
		Name
		<select value={me} onchange={(ev) => onMe(ev.currentTarget.value)}>
			<option value="">– Name wählen –</option>
			{#each rows as m (m.id)}<option value={m.id}>{m.name}</option>{/each}
		</select>
	</label>

	{#if overview}
		<div class="card compact">
			<div class="totals">
				<div class:due={overview.openMoney > 0}>
					<div class="muted small">Muss noch zahlen</div>
					<div class="big">{euro(overview.openMoney)}</div>
				</div>
				{#if fund.ledger}
					<div>
						<div class="muted small">Bisher eingezahlt</div>
						<div class="big">{euro(overview.paidTotal)}</div>
					</div>
				{/if}
			</div>

			<h3>Offene Strafen</h3>
			{#each overview.openFines as p (p.id)}
				<!-- Same layout for every fine, however long the text: title, then date and amount. -->
				<div class="line fine">
					<div class="fine-title">{p.title}</div>
					<div class="fine-meta">
						<span class="muted small">{formatDate(p.date)}</span>
						{#if isMonetary(p)}<strong>{euro(p.amount)}</strong>{:else}<span class="badge">{penaltyKindLabel.other}</span>{/if}
					</div>
					{#if !isMonetary(p) && p.description}<div class="small desc">{p.description}</div>{/if}
				</div>
			{:else}
				<p class="muted line">Keine</p>
			{/each}

			{#if overview.contributions.length}
				<h3>Beiträge</h3>
				{#each overview.contributions as x (x.c.id)}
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
				{#each overview.payments as t (t.id)}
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
{:else if current === 'transactions' && fund.ledger}
	<div class="card" style="overflow-x: auto">
		<table class="list cards">
			<thead><tr><th>Datum</th><th>Beschreibung</th><th>Name</th><th>Art</th><th class="amount">Betrag</th></tr></thead>
			<tbody>
				{#each fund.ledger.slice(0, ledgerLimit) as t (t.id)}
					<tr class:me={!!me && t.member === me}>
						<td class="nowrap m-meta">{formatDate(t.date)}</td>
						<td class="m-title">{t.description || '–'}</td>
						<td class="m-meta">{t.member ? memberName(t.member) : ''}</td>
						<td class="m-meta"><span class="badge">{categoryLabel[t.category]}</span></td>
						<td class="nowrap amount m-end" class:negative={t.amount < 0}>{euroSigned(t.amount)}</td>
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
{:else if current === 'penalties'}
	{#if openByMember.length}
		<h2>Offen pro Person</h2>
		<div class="card">
			<ul class="open-list">
				{#each openByMember as o (o.id)}
					<li><strong class:me={o.id === me}>{o.name}</strong> <span>{[o.amount > 0 ? euro(o.amount) : '', ...o.other].filter(Boolean).join(' + ')}</span></li>
				{/each}
			</ul>
		</div>
	{/if}

	<div class="row between">
		<h2>{showSettled ? 'Alle Strafen' : 'Offene Strafen'}</h2>
		{#if fund.settled}
			<label class="check small"><input type="checkbox" bind:checked={showSettled} /> auch bezahlte / erledigte</label>
		{/if}
	</div>
	<div class="card" style="overflow-x: auto">
		<table class="list cards">
			<thead><tr><th>Datum</th><th>Name</th><th>Strafe</th><th>Betrag</th>{#if showSettled}<th>Status</th>{/if}</tr></thead>
			<tbody>
				{#each fines as p (p.id)}
					<tr class:me={p.member === me}>
						<td class="nowrap m-meta">{formatDate(p.date)}</td>
						<td class="m-meta">{memberName(p.member)}</td>
						<td class="m-title">{p.title}</td>
						<td class:nowrap={isMonetary(p)} class:what={!isMonetary(p)} class={isMonetary(p) ? 'm-end' : 'm-full'}>
							{isMonetary(p) ? euro(p.amount) : p.description || penaltyKindLabel.other}
						</td>
						{#if showSettled}
							<td class="nowrap m-action m-push">
								{#if p.done_at}
									<span class="badge ok">{isMonetary(p) ? 'bezahlt' : 'erledigt'} {formatDate(p.done_at)}</span>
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
{:else if current === 'catalog'}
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
{:else if current === 'contributions'}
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
	.line.fine {
		display: block;
	}
	.fine-title {
		overflow-wrap: anywhere;
	}
	.fine-meta {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 0.75rem;
		margin-top: 0.1rem;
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
	.open-list .me {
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
	/* Phones (cards): the whole row is marked, not each cell. */
	@media (max-width: 600px) {
		table.list.cards td {
			padding: 0;
			border: none;
		}
		table.cards tr.me {
			background: var(--me);
			margin: 0 -0.5rem;
			padding-left: 0.5rem;
			padding-right: 0.5rem;
			border-radius: var(--radius-small);
		}
		table.cards tr.me td {
			background: none;
		}
	}
</style>
