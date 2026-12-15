<script lang="ts">
	// Transactions ("Buchungen"): every payment in or out of the team fund.
	import { pb } from '#lib/pb.ts';
	import { admin } from '#lib/admin-store.svelte.ts';
	import { canManageTreasury, dateInputToPb, treasury, treasuryAct } from '#lib/treasury-store.svelte.ts';
	import { AMOUNT_PROBLEM, categoryLabel, euroSigned, parseEuro, transactionsCsv } from '#lib/treasury.ts';
	import { showToast } from '#lib/toast.svelte.ts';
	import { rowsOf } from '#lib/checklist.ts';
	import { formatDate, todayInput } from '#lib/format.ts';
	import type { Transaction, TransactionCategory } from '#lib/types.ts';

	const data = $derived(admin.data!);
	const memberName = $derived(new Map(data.members.map((m) => [m.id, m.name])));
	const people = $derived(rowsOf(data.members));

	let filter = $state<'' | TransactionCategory>('');
	const list = $derived(filter ? treasury.transactions.filter((t) => t.category === filter) : treasury.transactions);

	const emptyForm = () => ({ kind: 'income' as 'income' | 'expense', amount: '', date: todayInput(), description: '', member: '' });
	let form = $state(emptyForm());

	async function book(e: SubmitEvent) {
		e.preventDefault();
		const amount = parseEuro(form.amount);
		if (!amount) return showToast(AMOUNT_PROBLEM);
		const ok = await treasuryAct(() =>
			pb.collection('transactions').create({
				team: data.team.id,
				date: dateInputToPb(form.date),
				amount: form.kind === 'expense' ? -amount : amount,
				category: form.kind,
				description: form.description.trim(),
				member: form.member
			})
		);
		if (ok) form = emptyForm();
	}

	function cancel(t: Transaction) {
		const linked = t.penalty ? ' Die Strafe ist danach wieder offen.' : t.contribution ? ' Der Beitrag ist danach wieder offen.' : '';
		if (!confirm(`Buchung „${t.description || categoryLabel[t.category]}“ (${euroSigned(t.amount)}) stornieren?${linked}`)) return;
		treasuryAct(() => pb.collection('transactions').delete(t.id));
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
	<div><button class="primary" type="submit">Buchen</button></div>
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
	<table class="cards">
		<thead>
			<tr><th>Datum</th><th>Beschreibung</th><th>Mitglied</th><th>Art</th><th>Betrag</th><th><span class="sr-only">Aktionen</span></th></tr>
		</thead>
		<tbody>
			{#each list as t (t.id)}
				<tr>
					<td class="nowrap m-meta">{formatDate(t.date)}</td>
					<td class="m-title">
						{t.description || '–'}
						{#if t.booked_by}<div class="muted small">gebucht von {t.booked_by}</div>{/if}
					</td>
					<td class="m-meta">{t.member ? memberName.get(t.member) ?? '(gelöscht)' : ''}</td>
					<td class="m-meta"><span class="badge">{categoryLabel[t.category]}</span></td>
					<td class="nowrap amount m-end" class:neg={t.amount < 0}>{euroSigned(t.amount)}</td>
					<td class="m-x">{#if canManageTreasury()}<button class="small danger" onclick={() => cancel(t)} title="Stornieren">✕</button>{/if}</td>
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
</style>
