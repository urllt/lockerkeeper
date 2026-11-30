<script lang="ts">
	// Fines catalogue: every fine with its amount – or a non-monetary fine (e.g. "Kuchen mitbringen").
	import { pb } from '#lib/pb.ts';
	import { admin } from '#lib/admin-store.svelte.ts';
	import { canManageTreasury, treasury, treasuryAct } from '#lib/treasury-store.svelte.ts';
	import { euro, penaltyKindLabel } from '#lib/treasury.ts';
	import type { PenaltyKind, PenaltyType } from '#lib/types.ts';

	const data = $derived(admin.data!);
	const kindOf = (t: PenaltyType): PenaltyKind => t.kind || 'money';
	const groups = $derived(
		(['money', 'other'] as const).map((kind) => ({ kind, items: treasury.penaltyTypes.filter((t) => kindOf(t) === kind) }))
	);
	const used = $derived.by(() => {
		const counts = new Map<string, number>();
		for (const p of treasury.penalties) if (p.penalty_type) counts.set(p.penalty_type, (counts.get(p.penalty_type) ?? 0) + 1);
		return counts;
	});

	const parseAmount = (v: string) => Math.abs(Number(String(v).replace(',', '.'))) || 0;

	let form = $state({ name: '', kind: 'money' as PenaltyKind, amount: '', description: '' });
	async function add(e: SubmitEvent) {
		e.preventDefault();
		const ok = await treasuryAct(() =>
			pb.collection('penalty_types').create({
				team: data.team.id,
				name: form.name.trim(),
				kind: form.kind,
				amount: form.kind === 'money' ? parseAmount(form.amount) : 0,
				description: form.description.trim()
			})
		);
		if (ok) form = { name: '', kind: form.kind, amount: '', description: '' };
	}

	const update = (t: PenaltyType, patch: Partial<PenaltyType>) => treasuryAct(() => pb.collection('penalty_types').update(t.id, patch));

	function setKind(t: PenaltyType, kind: PenaltyKind) {
		update(t, kind === 'other' ? { kind, amount: 0 } : { kind });
	}

	function remove(t: PenaltyType) {
		if (!confirm(`„${t.name}“ aus dem Strafenkatalog löschen? Bereits vergebene Strafen bleiben erhalten.`)) return;
		treasuryAct(() => pb.collection('penalty_types').delete(t.id));
	}
</script>

{#if canManageTreasury()}
<form class="card stack" onsubmit={add}>
	<h3>Neuer Eintrag</h3>
	<div class="form-grid">
		<label class="field" style="grid-column: span 2">
			Strafe <input bind:value={form.name} placeholder={form.kind === 'money' ? 'z. B. Zu spät zum Training' : 'z. B. Kuchen fürs Team mitbringen'} required />
		</label>
		<label class="field">
			Art
			<select bind:value={form.kind}>
				<option value="money">{penaltyKindLabel.money}</option>
				<option value="other">{penaltyKindLabel.other}</option>
			</select>
		</label>
		{#if form.kind === 'money'}
			<label class="field">Betrag (€) <input inputmode="decimal" bind:value={form.amount} placeholder="2,00" required /></label>
		{/if}
		<label class="field" style="grid-column: 1 / -1">
			{form.kind === 'other' ? 'Was genau ist zu tun?' : 'Beschreibung (optional)'}
			<textarea
				class="input"
				rows="2"
				maxlength="500"
				bind:value={form.description}
				required={form.kind === 'other'}
				placeholder={form.kind === 'other'
					? 'z. B. Selbstgebackener Kuchen fürs nächste Training – muss für die ganze Mannschaft reichen'
					: 'z. B. gilt ab 5 Minuten Verspätung'}
			></textarea>
		</label>
	</div>
	<div><button class="primary" type="submit">Hinzufügen</button></div>
</form>
{/if}

{#each groups as g (g.kind)}
	<h2>{g.kind === 'money' ? 'Geldstrafen' : 'Sachstrafen'}</h2>
	<div class="card" style="overflow-x: auto">
		{#if g.items.length}
			<table>
				<thead>
					<tr><th>Strafe</th><th>Art</th>{#if g.kind === 'money'}<th>Betrag</th>{/if}<th>vergeben</th><th></th></tr>
				</thead>
				<tbody>
					{#each g.items as t (t.id)}
						{#if !canManageTreasury()}
							<tr>
								<td style="width: 100%">
									{t.name}
									{#if t.description}<div class="muted small desc">{t.description}</div>{/if}
								</td>
								<td>{penaltyKindLabel[kindOf(t)]}</td>
								{#if g.kind === 'money'}<td class="nowrap">{euro(t.amount)}</td>{/if}
								<td class="muted small">{used.get(t.id) ?? 0}×</td>
								<td></td>
							</tr>
						{:else}
						<tr>
							<td style="width: 100%">
								<input value={t.name} aria-label="Name" style="width: 100%; min-width: 10rem"
									onchange={(e) => e.currentTarget.value.trim() && update(t, { name: e.currentTarget.value.trim() })} />
								<textarea
									class="input desc-input"
									rows="1"
									maxlength="500"
									value={t.description ?? ''}
									placeholder={kindOf(t) === 'other' ? 'Was genau ist zu tun?' : 'Beschreibung (optional)'}
									aria-label={`Beschreibung von ${t.name}`}
									onchange={(e) => update(t, { description: e.currentTarget.value.trim() })}
								></textarea>
							</td>
							<td>
								<select value={kindOf(t)} onchange={(e) => setKind(t, e.currentTarget.value as PenaltyKind)} aria-label={`Art von ${t.name}`}>
									<option value="money">{penaltyKindLabel.money}</option>
									<option value="other">{penaltyKindLabel.other}</option>
								</select>
							</td>
							{#if g.kind === 'money'}
								<td class="nowrap">
									<input value={String(t.amount).replace('.', ',')} inputmode="decimal" style="width: 5.5rem; text-align: right"
										aria-label={`Betrag von ${t.name}`}
										onchange={(e) => update(t, { amount: parseAmount(e.currentTarget.value) })} /> €
								</td>
							{/if}
							<td class="muted small">{used.get(t.id) ?? 0}×</td>
							<td><button class="small danger" onclick={() => remove(t)} title="Löschen">✕</button></td>
						</tr>
						{/if}
					{/each}
				</tbody>
			</table>
		{:else}
			<p class="muted" style="margin: 0">Noch keine {g.kind === 'money' ? 'Geldstrafen' : 'Sachstrafen'}.</p>
		{/if}
	</div>
{/each}

<p class="muted small">
	Strafen werden im Tab „Strafen“ immer aus diesem Katalog vergeben. Änderungen am Betrag gelten für neu vergebene
	Strafen – bereits vergebene behalten ihren Betrag. Sachstrafen buchen kein Geld, sie werden als „erledigt“ markiert.
	Die Beschreibung sehen alle bei der vergebenen Strafe.
</p>

<style>
	.desc {
		margin-top: 0.15rem;
		white-space: pre-line;
	}
	.desc-input {
		margin-top: 0.35rem;
		font-size: 0.85rem;
		resize: vertical;
		min-height: 2.1rem;
	}
</style>
