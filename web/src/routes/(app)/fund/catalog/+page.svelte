<script lang="ts">
	// Fines catalogue: every fine with its amount – or a non-monetary fine (e.g. "Kuchen mitbringen").
	import { pb } from '#lib/pb.ts';
	import { admin } from '#lib/admin-store.svelte.ts';
	import { canManageTreasury, treasury, treasuryAct } from '#lib/treasury-store.svelte.ts';
	import { AMOUNT_PROBLEM, fineRateLabel, parseEuro, penaltyKindLabel } from '#lib/treasury.ts';
	import { showToast } from '#lib/toast.svelte.ts';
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

	const emptyForm = (kind: PenaltyKind = 'money') => ({ name: '', kind, amount: '', byMinutes: false, perMinutes: 5, description: '' });
	let form = $state(emptyForm());
	const parseMinutes = (v: string) => Math.max(0, Math.round(Number(v) || 0));
	async function add(e: SubmitEvent) {
		e.preventDefault();
		if (form.kind === 'money' && !parseEuro(form.amount)) return showToast(AMOUNT_PROBLEM);
		const ok = await treasuryAct(() =>
			pb.collection('penalty_types').create({
				team: data.team.id,
				name: form.name.trim(),
				kind: form.kind,
				amount: form.kind === 'money' ? parseEuro(form.amount) : 0,
				per_minutes: form.kind === 'money' && form.byMinutes ? form.perMinutes : 0,
				description: form.description.trim()
			})
		);
		if (ok) form = emptyForm(form.kind);
	}

	const update = (t: PenaltyType, patch: Partial<PenaltyType>) => treasuryAct(() => pb.collection('penalty_types').update(t.id, patch));

	function setAmount(t: PenaltyType, input: HTMLInputElement) {
		const amount = parseEuro(input.value);
		if (!amount) {
			input.value = String(t.amount).replace('.', ',');
			return showToast(AMOUNT_PROBLEM);
		}
		update(t, { amount });
	}

	function setKind(t: PenaltyType, kind: PenaltyKind) {
		update(t, kind === 'other' ? { kind, amount: 0, per_minutes: 0 } : { kind });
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
			<label class="field">
				Berechnung
				<select bind:value={form.byMinutes}>
					<option value={false}>fester Betrag</option>
					<option value={true}>nach Minuten zu spät</option>
				</select>
			</label>
			<label class="field">
				{form.byMinutes ? 'Betrag (€) pro Block' : 'Betrag (€)'}
				<input inputmode="decimal" bind:value={form.amount} placeholder={form.byMinutes ? '5,00' : '2,00'} required />
			</label>
			{#if form.byMinutes}
				<label class="field">
					pro angefangene … Minuten
					<input type="number" min="1" max="240" bind:value={form.perMinutes} required />
				</label>
				<p class="muted small" style="grid-column: 1 / -1; margin: 0">
					Beispiel: 7 Min. zu spät = 2 angefangene {form.perMinutes || '…'} Min. = 2 × {form.amount || '…'} €.
				</p>
			{/if}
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
			<table class="cards">
				<thead>
					<tr><th>Strafe</th><th>Art</th>{#if g.kind === 'money'}<th>Betrag</th>{/if}<th>vergeben</th><th><span class="sr-only">Aktionen</span></th></tr>
				</thead>
				<tbody>
					{#each g.items as t (t.id)}
						{#if !canManageTreasury()}
							<tr>
								<td style="width: 100%" class="m-title">
									{t.name}
									{#if t.description}<div class="muted small desc">{t.description}</div>{/if}
								</td>
								<td class="m-meta">{penaltyKindLabel[kindOf(t)]}</td>
								{#if g.kind === 'money'}<td class="nowrap m-end">{fineRateLabel(t)}</td>{/if}
								<td class="muted small m-meta">{used.get(t.id) ?? 0}× vergeben</td>
								<td class="m-action"></td>
							</tr>
						{:else}
						<tr class="edit">
							<td style="width: 100%" class="m-title">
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
							<td class="m-meta">
								<select value={kindOf(t)} onchange={(e) => setKind(t, e.currentTarget.value as PenaltyKind)} aria-label={`Art von ${t.name}`}>
									<option value="money">{penaltyKindLabel.money}</option>
									<option value="other">{penaltyKindLabel.other}</option>
								</select>
							</td>
							{#if g.kind === 'money'}
								<td class="nowrap m-meta amount-cell">
									<input value={String(t.amount).replace('.', ',')} inputmode="decimal" style="width: 5.5rem; text-align: right"
										aria-label={`Betrag von ${t.name}`}
										onchange={(e) => setAmount(t, e.currentTarget)} /> <span class="eur">€</span>
									<div class="muted small per">
										pro angefangene
										<input type="number" min="0" max="240" value={t.per_minutes || ''} placeholder="–" aria-label={`Minuten-Block von ${t.name}`}
											onchange={(e) => update(t, { per_minutes: parseMinutes(e.currentTarget.value) })} />
										Min.
									</div>
								</td>
							{/if}
							<td class="muted small m-meta">{used.get(t.id) ?? 0}×<span class="phone-only">&nbsp;vergeben</span></td>
							<td class="m-x"><button class="small danger" onclick={() => remove(t)} title="Löschen">✕</button></td>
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

<p class="muted small">Ein geänderter Betrag gilt nur für neu vergebene Strafen. Die Beschreibung sehen alle.</p>

<style>
	.desc {
		margin-top: 0.15rem;
		white-space: pre-line;
	}
	.per {
		margin-top: 0.3rem;
		white-space: nowrap;
	}
	.per input {
		width: 3.6rem;
		padding: 0.15rem 0.3rem;
		font-size: 0.85rem;
		text-align: right;
	}
	.desc-input {
		margin-top: 0.35rem;
		font-size: 0.85rem;
		resize: vertical;
		min-height: 2.1rem;
	}
	/* Phones: name and description with ✕ on top, kind / amount / count below. */
	@media (max-width: 600px) {
		tr.edit td.m-title input,
		tr.edit .desc-input {
			min-width: 0 !important;
			width: 100%;
		}
		tr.edit td.m-meta {
			color: var(--text);
		}
		/* the cell's content joins the row: [Art] [Betrag €] [n× vergeben] [✕], then the minutes */
		tr.edit td.amount-cell {
			display: contents;
		}
		tr.edit td.amount-cell > input,
		tr.edit td.amount-cell > .eur {
			order: 4;
		}
		tr.edit td.amount-cell > input {
			margin-right: -0.3rem;
		}
		.per {
			order: 6;
			flex: 1 1 100%;
			margin-top: 0;
		}
	}
	.phone-only {
		display: none;
	}
	@media (max-width: 600px) {
		.phone-only {
			display: inline;
		}
	}
</style>
