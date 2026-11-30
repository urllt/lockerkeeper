<script lang="ts">
	// Fines: catalogue, giving fines to members, marking them as paid (creates a transaction).
	import { pb } from '#lib/pb.ts';
	import { admin } from '#lib/admin-store.svelte.ts';
	import { dateInputToPb, todayPb, treasury, treasuryAct } from '#lib/treasury-store.svelte.ts';
	import { euro, openPerMember, penaltyPayments } from '#lib/treasury.ts';
	import { rowsOf } from '#lib/checklist.ts';
	import { formatDate, todayInput } from '#lib/format.ts';
	import type { Penalty, PenaltyType } from '#lib/types.ts';

	const data = $derived(admin.data!);
	const people = $derived(rowsOf(data.members));
	const memberName = $derived(new Map(data.members.map((m) => [m.id, m.name])));
	const paid = $derived(penaltyPayments(treasury.transactions));

	let showPaid = $state(false);
	const list = $derived(showPaid ? treasury.penalties : treasury.penalties.filter((p) => !paid.has(p.id)));
	const openByMember = $derived(
		[...openPerMember(data.members, treasury.penalties, [], treasury.transactions).entries()]
			.filter(([, v]) => v.penalties > 0)
			.map(([id, v]) => ({ name: memberName.get(id) ?? '?', amount: v.penalties }))
			.sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'de'))
	);

	// ---- Give a fine -------------------------------------------------------------------
	const emptyForm = () => ({ member: '', type: '', title: '', amount: '', date: todayInput(), note: '' });
	let form = $state(emptyForm());

	function pickType(id: string) {
		form.type = id;
		const t = treasury.penaltyTypes.find((x) => x.id === id);
		if (t) {
			form.title = t.name;
			form.amount = String(t.amount).replace('.', ',');
		}
	}

	async function give(e: SubmitEvent) {
		e.preventDefault();
		const amount = Math.abs(Number(String(form.amount).replace(',', '.')));
		await treasuryAct(() =>
			pb.collection('penalties').create({
				team: data.team.id,
				member: form.member,
				penalty_type: form.type,
				title: form.title.trim(),
				amount,
				date: dateInputToPb(form.date),
				note: form.note.trim()
			})
		);
		if (!treasury.error) form = { ...emptyForm(), date: form.date };
	}

	function markPaid(p: Penalty) {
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
	}

	function cancelPayment(p: Penalty) {
		const t = paid.get(p.id);
		if (!t || !confirm(`Zahlung für „${p.title}“ von ${memberName.get(p.member)} stornieren?`)) return;
		treasuryAct(() => pb.collection('transactions').delete(t.id));
	}

	function remove(p: Penalty) {
		if (!confirm(`Strafe „${p.title}“ für ${memberName.get(p.member)} löschen?`)) return;
		treasuryAct(() => pb.collection('penalties').delete(p.id));
	}

	// ---- Catalogue -----------------------------------------------------------------------
	let newType = $state({ name: '', amount: '' });
	async function addType(e: SubmitEvent) {
		e.preventDefault();
		await treasuryAct(() =>
			pb.collection('penalty_types').create({
				team: data.team.id,
				name: newType.name.trim(),
				amount: Math.abs(Number(String(newType.amount).replace(',', '.')))
			})
		);
		if (!treasury.error) newType = { name: '', amount: '' };
	}
	const updateType = (t: PenaltyType, patch: Partial<PenaltyType>) =>
		treasuryAct(() => pb.collection('penalty_types').update(t.id, patch));
	function removeType(t: PenaltyType) {
		if (!confirm(`„${t.name}“ aus dem Strafenkatalog löschen? Bereits vergebene Strafen bleiben.`)) return;
		treasuryAct(() => pb.collection('penalty_types').delete(t.id));
	}
</script>

<form class="card stack" onsubmit={give}>
	<h3>Strafe vergeben</h3>
	<div class="form-grid">
		<label class="field">
			Mitglied
			<select bind:value={form.member} required>
				<option value="" disabled>– wählen –</option>
				{#each people as m (m.id)}<option value={m.id}>{m.name}</option>{/each}
			</select>
		</label>
		<label class="field">
			Aus Katalog
			<select value={form.type} onchange={(e) => pickType(e.currentTarget.value)}>
				<option value="">– frei eingeben –</option>
				{#each treasury.penaltyTypes as t (t.id)}<option value={t.id}>{t.name} ({euro(t.amount)})</option>{/each}
			</select>
		</label>
		<label class="field">Grund <input bind:value={form.title} placeholder="z. B. Zu spät zum Training" required /></label>
		<label class="field">Betrag (€) <input inputmode="decimal" bind:value={form.amount} placeholder="2,00" required /></label>
		<label class="field">Datum <input type="date" bind:value={form.date} required /></label>
		<label class="field">Notiz (optional) <input bind:value={form.note} /></label>
	</div>
	<div><button class="primary" type="submit">Strafe vergeben</button></div>
</form>

{#if openByMember.length}
	<h2>Offene Strafen pro Person</h2>
	<div class="card">
		<p class="names">
			{#each openByMember as o, i (o.name)}<span class="nowrap"><strong>{o.name}</strong> {euro(o.amount)}</span>{i < openByMember.length - 1 ? ' · ' : ''}{/each}
		</p>
	</div>
{/if}

<div class="row between">
	<h2>{showPaid ? 'Alle Strafen' : 'Offene Strafen'}</h2>
	<label class="check small"><input type="checkbox" bind:checked={showPaid} /> auch bezahlte</label>
</div>
<div class="card" style="overflow-x: auto">
	<table>
		<thead><tr><th>Datum</th><th>Mitglied</th><th>Grund</th><th>Betrag</th><th>Status</th><th></th></tr></thead>
		<tbody>
			{#each list as p (p.id)}
				{@const t = paid.get(p.id)}
				<tr>
					<td class="nowrap">{formatDate(p.date)}</td>
					<td>{memberName.get(p.member) ?? '(gelöscht)'}</td>
					<td>{p.title}{#if p.note}<div class="muted small">{p.note}</div>{/if}</td>
					<td class="nowrap">{euro(p.amount)}</td>
					<td class="nowrap">
						{#if t}
							<span class="badge ok" title={t.booked_by ? `gebucht von ${t.booked_by}` : ''}>bezahlt {formatDate(t.date)}</span>
							<button class="small" onclick={() => cancelPayment(p)}>Stornieren</button>
						{:else}
							<button class="small primary" onclick={() => markPaid(p)}>Bezahlt</button>
						{/if}
					</td>
					<td>{#if !t}<button class="small danger" onclick={() => remove(p)} title="Löschen">✕</button>{/if}</td>
				</tr>
			{:else}
				<tr><td colspan="6" class="muted">{showPaid ? 'Noch keine Strafen.' : 'Keine offenen Strafen. 🎉'}</td></tr>
			{/each}
		</tbody>
	</table>
</div>

<details>
	<summary>Strafenkatalog</summary>
	<div class="card stack">
		{#each treasury.penaltyTypes as t (t.id)}
			<div class="row">
				<input class="grow" value={t.name} aria-label="Name"
					onchange={(e) => e.currentTarget.value.trim() && updateType(t, { name: e.currentTarget.value.trim() })} />
				<input value={String(t.amount).replace('.', ',')} inputmode="decimal" style="width: 6rem" aria-label="Betrag"
					onchange={(e) => updateType(t, { amount: Math.abs(Number(e.currentTarget.value.replace(',', '.'))) || 0 })} />
				<span class="muted">€</span>
				<button class="small danger" onclick={() => removeType(t)} title="Löschen">✕</button>
			</div>
		{/each}
		<form class="row" onsubmit={addType}>
			<input class="grow" bind:value={newType.name} placeholder="z. B. Handy beim Training" required aria-label="Name" />
			<input bind:value={newType.amount} inputmode="decimal" placeholder="1,00" style="width: 6rem" required aria-label="Betrag" />
			<span class="muted">€</span>
			<button type="submit">Hinzufügen</button>
		</form>
	</div>
</details>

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
</style>
