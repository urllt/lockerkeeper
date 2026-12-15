<script lang="ts">
	// Contribution list like the duty list: rows = members, columns = contributions, tick = paid.
	import { GROUPS, groupOf, roleLabels, rowsOf } from '../checklist';
	import { contributionKey, contributionPayments, contributionStatus, euro, isExempt } from '../treasury';
	import { formatDate } from '../format';
	import type { Contribution, Member, Transaction } from '../types';

	let {
		members,
		me = '',
		contributions,
		transactions,
		excludeMode = false,
		editable = true,
		pending = new Set<string>(),
		onToggle,
		onToggleExempt
	}: {
		members: Member[];
		me?: string;
		contributions: Contribution[];
		transactions: Transaction[];
		excludeMode?: boolean;
		editable?: boolean;
		pending?: Set<string>;
		onToggle: (m: Member, c: Contribution) => void;
		onToggleExempt: (m: Member, c: Contribution) => void;
	} = $props();

	const rows = $derived(rowsOf(members));
	const payments = $derived(contributionPayments(transactions));
	const multipleGroups = $derived(new Set(rows.map(groupOf)).size > 1);
	const startsGroup = (i: number) => multipleGroups && (i === 0 || groupOf(rows[i - 1]) !== groupOf(rows[i]));
	const paidText = (t: Transaction) => `bezahlt am ${formatDate(t.date)}${t.booked_by ? ' · gebucht von ' + t.booked_by : ''}`;
</script>

<div class="scroll">
	<table class="matrix">
		<thead>
			<tr>
				<th class="name">Name</th>
				{#each contributions as c (c.id)}
					<th>
						{c.name}
						<span class="sub">{euro(c.amount)}{c.due ? ` · bis ${formatDate(c.due)}` : ''}</span>
					</th>
				{/each}
			</tr>
		</thead>
		<tbody>
			{#each rows as m, i (m.id)}
				{#if startsGroup(i)}
					<tr class="group"><td class="name" colspan="99">{GROUPS.find((g) => g.id === groupOf(m))?.label}</td></tr>
				{/if}
				{@const extra = roleLabels(m, ['player', 'inactive'])}
				<tr class:me={m.id === me} class:inactive={groupOf(m) === 'inactive'}>
					<td class="name" title={groupOf(m) === 'inactive' ? 'inaktiv' : undefined}>
						{m.name}{#if extra}<span class="roles">{extra}</span>{/if}
					</td>
					{#each contributions as c (c.id)}
						{@const paid = payments.get(contributionKey(c.id, m.id))}
						{@const exempt = isExempt(m, c.id)}
						<td class:hit-cell={editable && !excludeMode && !(exempt && !paid)}>
							{#if excludeMode}
								<button class="pill" class:out={exempt} onclick={() => onToggleExempt(m, c)}
									title={exempt ? `${m.name} muss ${c.name} wieder zahlen` : `${m.name} von ${c.name} ausschließen`}>
									{exempt ? 'ausgeschlossen' : 'zahlt'}
								</button>
							{:else if exempt && !paid}
								<span class="sr-only">ausgeschlossen</span>
							{:else if !editable}
								<span class="tick" class:on={!!paid} role="img" aria-label={paid ? 'bezahlt' : 'offen'}
									title={paid ? paidText(paid) : 'offen'}>{#if paid}✓{/if}</span>
							{:else}
								<button
									class="hit"
									class:pending={pending.has(contributionKey(c.id, m.id))}
									aria-pressed={!!paid}
									aria-label={`${m.name} – ${c.name}`}
									title={paid ? `${paidText(paid)} – Klick zum Stornieren` : `Als bezahlt markieren (${euro(c.amount)})`}
									onclick={() => onToggle(m, c)}
								>
									<span class="tick" class:on={!!paid}>{#if paid}✓{/if}</span>
								</button>
							{/if}
						</td>
					{/each}
				</tr>
			{/each}
		</tbody>
		{#if !excludeMode && rows.length}
			<tfoot>
				<tr>
					<td class="name muted small">bezahlt</td>
					{#each contributions as c (c.id)}
						{@const s = contributionStatus(c, members, payments)}
						<td class="small" class:complete={s.total > 0 && s.paid === s.total}>
							{s.paid}/{s.total}<br /><span class="muted">{euro(s.paid * c.amount)}</span>
						</td>
					{/each}
				</tr>
			</tfoot>
		{/if}
	</table>
</div>

<style>
	.scroll {
		position: relative;
		overflow-x: auto;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--card);
	}
	.matrix {
		border-collapse: separate;
		border-spacing: 0;
		width: 100%;
		font-size: 0.95rem;
	}
	th,
	td {
		padding: 0.35rem 0.6rem;
		border-bottom: 1px solid var(--line);
		text-align: center;
		white-space: nowrap;
	}
	th {
		font-weight: 600;
		font-size: 0.9rem;
		vertical-align: bottom;
	}
	.sub {
		display: block;
		font-weight: 400;
		font-size: 0.75rem;
		color: var(--muted);
	}
	.name {
		text-align: left;
		position: sticky;
		left: 0;
		background: var(--card);
		z-index: 1;
		min-width: 6.5rem;
	}
	tr.group td {
		font-size: 0.75rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: var(--muted);
		background: var(--bg);
		padding-top: 0.5rem;
	}
	.roles {
		display: block;
		font-size: 0.7rem;
		font-weight: 400;
		color: var(--muted);
	}
	tr.me td {
		background: var(--me);
		font-weight: 600;
	}
	tr.inactive td.name {
		color: var(--muted); /* lighter, but still readable (WCAG AA) */
	}
	tr.inactive .tick {
		opacity: 0.4;
	}
	tfoot td {
		border-bottom: none;
		color: var(--muted);
	}
	tfoot td.complete {
		color: var(--ok);
		font-weight: 600;
	}
	.pill {
		font-size: 0.8rem;
		padding: 0.2rem 0.7rem;
		border-radius: 999px;
		border: 1px solid var(--ok);
		color: var(--ok);
		background: var(--ok-soft);
		cursor: pointer;
	}
	.pill.out {
		border-color: var(--line);
		color: var(--muted);
		background: transparent;
		text-decoration: line-through;
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
	}
	@media (max-width: 600px) {
		th,
		td {
			padding: 0.3rem;
		}
		th {
			white-space: normal;
			font-size: 0.75rem;
		}
	}
	/* Phones: contribution names wrap, narrow columns, names may wrap – fits without scrolling
	   for the usual few contributions. */
	@media (max-width: 600px) {
		th,
		td {
			padding: 0.3rem 0.25rem;
		}
		th {
			white-space: normal;
			font-size: 0.8rem;
			line-height: 1.2;
			hyphens: auto; /* "Weihnachts-feier" (html lang="de") */
		}
		.name {
			min-width: 4.25rem;
			max-width: 7rem;
			padding-left: 0.4rem;
			white-space: normal;
		}
	}
</style>
