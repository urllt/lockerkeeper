<script lang="ts">
	// Transactions ("Buchungen"): every payment in or out of the team fund.
	import { pb } from '#lib/pb.ts';
	import { admin } from '#lib/admin-store.svelte.ts';
	import { canManageTreasury, dateInputToPb, isTreasurer, treasury, treasuryAct } from '#lib/treasury-store.svelte.ts';
	import { categoryLabel, euroSigned, transactionsCsv } from '#lib/treasury.ts';
	import { rowsOf } from '#lib/checklist.ts';
	import { formatDate, todayInput } from '#lib/format.ts';
	import type { Transaction, TransactionCategory } from '#lib/types.ts';

	const data = $derived(admin.data!);
	const memberName = $derived(new Map(data.members.map((m) => [m.id, m.name])));
	const people = $derived(rowsOf(data.members));

	let filter = $state<'' | TransactionCategory>('');
	const list = $derived(filter ? treasury.transactions.filter((t) => t.category === filter) : treasury.transactions);

	const emptyForm = () => ({ kind: 'income' as 'income' | 'expense', amount: '', date: todayInput(), description: '', member: '', private: false });
	let form = $state(emptyForm());

	async function book(e: SubmitEvent) {
		e.preventDefault();
		const amount = Math.abs(Number(String(form.amount).replace(',', '.')));
		if (!amount) return;
		const ok = await treasuryAct(() =>
			pb.collection('transactions').create({
				team: data.team.id,
				date: dateInputToPb(form.date),
				amount: form.kind === 'expense' ? -amount : amount,
				category: form.kind,
				description: form.description.trim(),
				member: form.member,
				private: isTreasurer() && form.private
			})
		);
		if (ok) form = emptyForm();
	}

	function cancel(t: Transaction) {
		const linked = t.penalty ? ' Die Strafe ist danach wieder offen.' : t.contribution ? ' Der Beitrag ist danach wieder offen.' : '';
		if (!confirm(`Buchung „${t.description || categoryLabel[t.category]}“ (${euroSigned(t.amount)}) stornieren?${linked}`)) return;
		treasuryAct(() => pb.collection('transactions').delete(t.id));
	}

	function setPrivate(t: Transaction, value: boolean) {
		const question = value
			? `Buchung „${t.description}“ vertraulich machen? Dann sehen nur noch Kassenwarte Grund und Betrag.`
			: `Buchung „${t.description}“ (${euroSigned(t.amount)}) für alle sichtbar machen? Danach sehen alle im Team Grund und Betrag.`;
		if (!confirm(question)) return;
		treasuryAct(() => pb.collection('transactions').update(t.id, { private: value }));
	}

	function exportCsv() {
		const csv = transactionsCsv(treasury.transactions, (id) => memberName.get(id) ?? '');
		const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
		const a = document.createElement('a');
		a.href = url;
		a.download = `kasse-${todayInput()}.csv`;
		a.click();
		URL.revokeObjectURL(url);
	}
</script>

{#if canManageTreasury()}
<form class="card stack" onsubmit={book}>
	<h3>Neue Buchung</h3>
	<div class="form-grid">
		<label class="field">
			Art
			<select bind:value={form.kind}>
				<option value="income">Einnahme</option>
				<option value="expense">Ausgabe</option>
			</select>
		</label>
		<label class="field">Betrag (€) <input inputmode="decimal" bind:value={form.amount} placeholder="0,00" required /></label>
		<label class="field">Datum <input type="date" bind:value={form.date} required /></label>
		<label class="field">
			Mitglied (optional)
			<select bind:value={form.member}>
				<option value="">–</option>
				{#each people as m (m.id)}<option value={m.id}>{m.name}</option>{/each}
			</select>
		</label>
		<label class="field" style="grid-column: 1 / -1">
			Beschreibung <input bind:value={form.description} placeholder="z. B. Spende Sponsor, Neue Bälle, Mannschaftsabend" required />
		</label>
	</div>
	{#if isTreasurer()}
		<label class="check">
			<input type="checkbox" bind:checked={form.private} />
			<span>
				Vertraulich – Grund und Betrag sehen nur Kassenwarte
				<span class="muted small">(z. B. Weihnachtsgeschenke). Für alle anderen fehlt die Buchung auch im Kassenstand.</span>
			</span>
		</label>
	{/if}
	<div><button class="primary" type="submit">Buchen</button></div>
	<p class="muted small">Strafen und Beiträge werden automatisch gebucht, wenn du sie in den Tabs „Strafen“ und „Beiträge“ als bezahlt markierst.</p>
</form>
{/if}

<div class="row between">
	<h2>Alle Buchungen</h2>
	<div class="row">
		<select bind:value={filter} aria-label="Art filtern">
			<option value="">Alle Arten</option>
			{#each Object.entries(categoryLabel) as [value, label] (value)}<option {value}>{label}</option>{/each}
		</select>
		<button class="small" onclick={exportCsv} disabled={!treasury.transactions.length}>CSV exportieren</button>
	</div>
</div>

<div class="card" style="overflow-x: auto">
	<table>
		<thead>
			<tr><th>Datum</th><th>Beschreibung</th><th>Mitglied</th><th>Art</th><th>Betrag</th><th></th></tr>
		</thead>
		<tbody>
			{#each list as t (t.id)}
				<tr class:private={t.private}>
					<td class="nowrap">{formatDate(t.date)}</td>
					<td>
						{t.description || '–'}
						{#if t.private}<span class="badge private-badge">vertraulich</span>{/if}
						{#if t.booked_by}<div class="muted small">gebucht von {t.booked_by}</div>{/if}
						{#if isTreasurer() && (t.category === 'income' || t.category === 'expense')}
							<div class="small">
								<button class="link" onclick={() => setPrivate(t, !t.private)}>
									{t.private ? 'für alle sichtbar machen' : 'vertraulich machen'}
								</button>
							</div>
						{/if}
					</td>
					<td>{t.member ? memberName.get(t.member) ?? '(gelöscht)' : ''}</td>
					<td><span class="badge">{categoryLabel[t.category]}</span></td>
					<td class="nowrap amount" class:neg={t.amount < 0}>{euroSigned(t.amount)}</td>
					<td>{#if canManageTreasury()}<button class="small danger" onclick={() => cancel(t)} title="Stornieren">✕</button>{/if}</td>
				</tr>
			{:else}
				<tr><td colspan="6" class="muted">Noch keine Buchungen.</td></tr>
			{/each}
		</tbody>
	</table>
</div>

<style>
	td:nth-child(2),
	th:nth-child(2) {
		text-align: left;
	}
	.amount {
		text-align: right !important;
		font-weight: 600;
		color: var(--ok);
	}
	.amount.neg {
		color: var(--danger);
	}
	tr.private {
		background: var(--accent-soft);
	}
	.private-badge {
		margin-left: 0.35rem;
	}
</style>
