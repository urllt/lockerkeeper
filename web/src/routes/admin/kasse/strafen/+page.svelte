<script lang="ts">
	// Fines: given from the catalogue only. Money fines are paid (creates a transaction),
	// non-monetary fines (e.g. "Kuchen mitbringen") are marked as done.
	import { resolve } from '$app/paths';
	import { pb } from '#lib/pb.ts';
	import { admin } from '#lib/admin-store.svelte.ts';
	import { canManageTreasury, dateInputToPb, todayPb, treasury, treasuryAct } from '#lib/treasury-store.svelte.ts';
	import { euro, fineRateLabel, isMonetary, lateFine, openPerMember, penaltyKindLabel, penaltyPayments } from '#lib/treasury.ts';
	import { rowsOf } from '#lib/checklist.ts';
	import { formatDate, todayInput } from '#lib/format.ts';
	import type { Penalty } from '#lib/types.ts';

	const data = $derived(admin.data!);
	const people = $derived(rowsOf(data.members));
	const memberName = $derived(new Map(data.members.map((m) => [m.id, m.name])));
	const paid = $derived(penaltyPayments(treasury.transactions));
	const isSettled = (p: Penalty) => (isMonetary(p) ? paid.has(p.id) : !!p.done_at);

	let showSettled = $state(false);
	const list = $derived(showSettled ? treasury.penalties : treasury.penalties.filter((p) => !isSettled(p)));

	// Open money per person + open non-monetary fines per person.
	const openByMember = $derived.by(() => {
		const money = openPerMember(data.members, treasury.penalties, [], treasury.transactions);
		const other = new Map<string, string[]>();
		for (const p of treasury.penalties) {
			if (!isMonetary(p) && !p.done_at) other.set(p.member, [...(other.get(p.member) ?? []), p.title]);
		}
		const ids = new Set([...[...money.entries()].filter(([, v]) => v.penalties > 0).map(([id]) => id), ...other.keys()]);
		return [...ids]
			.map((id) => ({ name: memberName.get(id) ?? '?', amount: money.get(id)?.penalties ?? 0, other: other.get(id) ?? [] }))
			.sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'de'));
	});

	// ---- Give a fine (from the catalogue) -----------------------------------------------
	const emptyForm = () => ({ member: '', type: '', date: todayInput(), note: '', minutes: '', rate: '' });
	let form = $state(emptyForm());
	const selectedType = $derived(treasury.penaltyTypes.find((t) => t.id === form.type));
	const byMinutes = $derived(!!selectedType?.per_minutes && selectedType.kind !== 'other');
	const parseAmount = (v: string) => Math.abs(Number(String(v).replace(',', '.'))) || 0;
	const amountText = (n: number) => String(n).replace('.', ',');
	/** Choosing a fine by minutes fills in the catalogue's amount per block (can be changed, e.g. double on match day). */
	function chooseType(id: string) {
		form.type = id;
		const t = treasury.penaltyTypes.find((x) => x.id === id);
		form.rate = t?.per_minutes ? amountText(t.amount) : '';
	}
	const late = $derived(
		byMinutes ? lateFine(Math.round(Number(form.minutes) || 0), selectedType!.per_minutes!, parseAmount(form.rate)) : null
	);
	const descriptionOf = (p: Penalty) => treasury.penaltyTypes.find((t) => t.id === p.penalty_type)?.description ?? '';

	async function give(e: SubmitEvent) {
		e.preventDefault();
		const t = selectedType;
		if (!t) return;
		const minutes = late ? Math.round(Number(form.minutes) || 0) : 0;
		if (late && !late.amount) return;
		const ok = await treasuryAct(() =>
			pb.collection('penalties').create({
				team: data.team.id,
				member: form.member,
				penalty_type: t.id,
				title: late ? `${t.name} (${minutes} Min.)` : t.name,
				amount: t.kind === 'other' ? 0 : late ? late.amount : t.amount,
				minutes,
				date: dateInputToPb(form.date),
				note: form.note.trim()
			})
		);
		if (ok) form = { ...emptyForm(), date: form.date, type: form.type, rate: form.rate };
	}

	function settle(p: Penalty) {
		if (isMonetary(p)) {
			treasuryAct(() =>
				pb.collection('transactions').create({
					team: data.team.id,
					date: todayPb(),
					amount: p.amount,
					category: 'penalty',
					description: `Strafe: ${p.title}`,
					member: p.member,
					penalty: p.id
				})
			);
		} else {
			treasuryAct(() => pb.collection('penalties').update(p.id, { done_at: todayPb() }));
		}
	}

	function reopen(p: Penalty) {
		const who = memberName.get(p.member);
		if (isMonetary(p)) {
			const t = paid.get(p.id);
			if (!t || !confirm(`Zahlung für „${p.title}“ von ${who} stornieren?`)) return;
			treasuryAct(() => pb.collection('transactions').delete(t.id));
		} else {
			if (!confirm(`„${p.title}“ von ${who} wieder als offen markieren?`)) return;
			treasuryAct(() => pb.collection('penalties').update(p.id, { done_at: '' }));
		}
	}

	function remove(p: Penalty) {
		if (!confirm(`Strafe „${p.title}“ für ${memberName.get(p.member)} löschen?`)) return;
		treasuryAct(() => pb.collection('penalties').delete(p.id));
	}
</script>

{#if canManageTreasury()}
<form class="card stack" onsubmit={give}>
	<h3>Strafe vergeben</h3>
	{#if treasury.penaltyTypes.length}
		<div class="form-grid">
			<label class="field">
				Mitglied
				<select bind:value={form.member} required>
					<option value="" disabled>– wählen –</option>
					{#each people as m (m.id)}<option value={m.id}>{m.name}</option>{/each}
				</select>
			</label>
			<label class="field" style="grid-column: span 2">
				Strafe
				<select value={form.type} onchange={(e) => chooseType(e.currentTarget.value)} required>
					<option value="" disabled>– aus dem Katalog wählen –</option>
					{#each treasury.penaltyTypes as t (t.id)}
						<option value={t.id}>{t.name} – {t.kind === 'other' ? penaltyKindLabel.other : fineRateLabel(t)}</option>
					{/each}
				</select>
			</label>
			{#if selectedType?.description}
				<p class="notice small" style="grid-column: 1 / -1; margin: 0">{selectedType.description}</p>
			{/if}
			{#if byMinutes && selectedType}
				<label class="field">
					Minuten zu spät
					<input type="number" min="1" max="1440" step="1" bind:value={form.minutes} placeholder="z. B. 7" required />
				</label>
				<label class="field">
					€ pro angefangene {selectedType.per_minutes} Min.
					<input inputmode="decimal" bind:value={form.rate} required />
				</label>
				<p class="late small" style="grid-column: 1 / -1; margin: 0">
					{#if late && late.blocks}
						{form.minutes} Min. = {late.blocks} angefangene {selectedType.per_minutes} Min. × {euro(parseAmount(form.rate))} =
						<strong>{euro(late.amount)}</strong>
						{#if parseAmount(form.rate) !== selectedType.amount}<span class="muted">(Katalog: {euro(selectedType.amount)})</span>{/if}
					{:else}
						<span class="muted">Minuten eintragen – der Betrag wird ausgerechnet.</span>
					{/if}
				</p>
			{/if}
			<label class="field">Datum <input type="date" bind:value={form.date} required /></label>
			<label class="field" style="grid-column: 1 / -1">Notiz (optional) <input bind:value={form.note} placeholder={byMinutes ? 'z. B. Spieltag – doppelter Satz' : ''} /></label>
		</div>
		<div>
			<button class="primary" type="submit" disabled={!!late && !late.amount}>
				Strafe vergeben{late?.amount ? ` (${euro(late.amount)})` : ''}
			</button>
		</div>
	{:else}
		<p class="muted">
			Der Strafenkatalog ist noch leer. Lege zuerst Strafen im Tab
			<a href={resolve('/admin/kasse/katalog')}>Strafenkatalog</a> an.
		</p>
	{/if}
</form>
{/if}

{#if openByMember.length}
	<h2>Offen pro Person</h2>
	<div class="card">
		<p class="names">
			{#each openByMember as o, i (o.name)}<span class="nowrap"><strong>{o.name}</strong>
				{[o.amount > 0 ? euro(o.amount) : '', ...o.other].filter(Boolean).join(' + ')}</span>{i < openByMember.length - 1 ? ' · ' : ''}{/each}
		</p>
	</div>
{/if}

<div class="row between">
	<h2>{showSettled ? 'Alle Strafen' : 'Offene Strafen'}</h2>
	<label class="check small"><input type="checkbox" bind:checked={showSettled} /> auch bezahlte / erledigte</label>
</div>
<div class="card" style="overflow-x: auto">
	<table>
		<thead><tr><th>Datum</th><th>Mitglied</th><th>Strafe</th><th>Betrag</th><th>Status</th><th></th></tr></thead>
		<tbody>
			{#each list as p (p.id)}
				{@const t = paid.get(p.id)}
				<tr>
					<td class="nowrap">{formatDate(p.date)}</td>
					<td>{memberName.get(p.member) ?? '(gelöscht)'}</td>
					<td>
						{p.title}
						{#if isMonetary(p) && descriptionOf(p)}<div class="muted small pre">{descriptionOf(p)}</div>{/if}
						{#if p.note}<div class="muted small">Notiz: {p.note}</div>{/if}
					</td>
					<!-- Money: the amount. Non-monetary: what has to be done (the catalogue description). -->
					<td class:nowrap={isMonetary(p)} class:what={!isMonetary(p)}>
						{isMonetary(p) ? euro(p.amount) : descriptionOf(p) || penaltyKindLabel.other}
					</td>
					<td class="nowrap">
						{#if isMonetary(p) && t}
							<span class="badge ok" title={t.booked_by ? `gebucht von ${t.booked_by}` : ''}>bezahlt {formatDate(t.date)}</span>
							{#if canManageTreasury()}<button class="small" onclick={() => reopen(p)}>Stornieren</button>{/if}
						{:else if !isMonetary(p) && p.done_at}
							<span class="badge ok">erledigt {formatDate(p.done_at)}</span>
							{#if canManageTreasury()}<button class="small" onclick={() => reopen(p)}>Wieder offen</button>{/if}
						{:else if canManageTreasury()}
							<button class="small primary" onclick={() => settle(p)}>{isMonetary(p) ? 'Bezahlt' : 'Erledigt'}</button>
						{:else}
							<span class="badge">offen</span>
						{/if}
					</td>
					<td>{#if !isSettled(p) && canManageTreasury()}<button class="small danger" onclick={() => remove(p)} title="Löschen">✕</button>{/if}</td>
				</tr>
			{:else}
				<tr><td colspan="6" class="muted">{showSettled ? 'Noch keine Strafen.' : 'Keine offenen Strafen. 🎉'}</td></tr>
			{/each}
		</tbody>
	</table>
</div>

<style>
	td:nth-child(2),
	td:nth-child(3),
	th:nth-child(2),
	th:nth-child(3) {
		text-align: left;
	}
	.names {
		margin: 0;
		line-height: 1.8;
	}
	.pre {
		white-space: pre-line;
	}
	.late {
		padding: 0.45rem 0.7rem;
		border-radius: 8px;
		background: var(--accent-soft);
	}
	td.what {
		white-space: pre-line;
		max-width: 18rem;
		text-align: left;
	}
</style>
