<script lang="ts">
	// Contributions everybody has to pay into the team fund – a list like the duty list.
	import { pb, errorMessage } from '#lib/pb.ts';
	import { showToast } from '#lib/toast.svelte.ts';
	import { admin, quick } from '#lib/admin-store.svelte.ts';
	import { canManageTreasury, dateInputToPb, todayPb, treasury, treasuryAct } from '#lib/treasury-store.svelte.ts';
	import { contributionKey, contributionPayments, contributionStatus, euro } from '#lib/treasury.ts';
	import ContributionMatrix from '#lib/components/ContributionMatrix.svelte';
	import { auth } from '#lib/auth.svelte.ts';
	import type { Contribution, Member, Transaction } from '#lib/types.ts';

	const data = $derived(admin.data!);
	const payments = $derived(contributionPayments(treasury.transactions));
	const openList = $derived(
		treasury.contributions
			.map((c) => ({ c, ...contributionStatus(c, data.members, payments) }))
			.filter((x) => x.open.length > 0)
	);

	let excludeMode = $state(false);
	let pending = $state(new Set<string>());
	let showForm = $state(false);
	const emptyForm = () => ({ name: '', amount: '', due: '', public: false });
	let form = $state(emptyForm());


	async function toggle(m: Member, c: Contribution) {
		const key = contributionKey(c.id, m.id);
		if (pending.has(key)) return;
		const paid = payments.get(key);
		if (paid && !confirm(`Zahlung von ${m.name} für „${c.name}“ (${euro(paid.amount)}) stornieren?`)) return;
		pending = new Set(pending).add(key);
		if (paid) {
			const ok = await quick(() => pb.collection('transactions').delete(paid.id));
			if (ok !== undefined) treasury.transactions = treasury.transactions.filter((t) => t.id !== paid.id);
		} else {
			try {
				const created = await pb.collection('transactions').create<Transaction>({
					team: data.team.id,
					date: todayPb(),
					amount: c.amount,
					category: 'contribution',
					description: c.name,
					member: m.id,
					contribution: c.id
				});
				treasury.transactions = [created, ...treasury.transactions];
			} catch (e) {
				showToast(errorMessage(e));
			}
		}
		const next = new Set(pending);
		next.delete(key);
		pending = next;
	}

	async function toggleExempt(m: Member, c: Contribution) {
		const current = m.excluded_contributions ?? [];
		const next = current.includes(c.id) ? current.filter((id) => id !== c.id) : [...current, c.id];
		const updated = await quick(() => pb.collection('members').update<Member>(m.id, { excluded_contributions: next }));
		if (updated) data.members = data.members.map((x) => (x.id === m.id ? updated : x));
	}

	async function addContribution(e: SubmitEvent) {
		e.preventDefault();
		const amount = Math.abs(Number(String(form.amount).replace(',', '.')));
		const ok = await treasuryAct(() =>
			pb.collection('contributions').create({
				team: data.team.id,
				name: form.name.trim(),
				amount,
				due: form.due ? dateInputToPb(form.due) : '',
				public: form.public
			})
		);
		if (ok) {
			form = emptyForm();
			showForm = false;
		}
	}

	const setPublic = (c: Contribution, value: boolean) =>
		treasuryAct(() => pb.collection('contributions').update(c.id, { public: value }));
	const publicCount = $derived(treasury.contributions.filter((c) => c.public).length);

	function removeContribution(c: Contribution) {
		if (!confirm(`Beitrag „${c.name}“ löschen? Bereits gebuchte Zahlungen bleiben in den Buchungen erhalten.`)) return;
		treasuryAct(() => pb.collection('contributions').delete(c.id));
	}
</script>

{#if openList.length}
	<div class="next">
		{#each openList as x (x.c.id)}
			<div class="card">
				<h3>{x.c.name} <span class="muted small">({euro(x.c.amount)})</span></h3>
				<div class="muted small">Noch offen ({x.open.length} von {x.total}, {euro(x.openAmount)}):</div>
				<p class="names">{x.open.map((m) => m.name).join(', ')}</p>
			</div>
		{/each}
	</div>
{/if}

{#if canManageTreasury()}
<div class="row between" style="margin-bottom: .75rem">
	<button class:primary={excludeMode} onclick={() => (excludeMode = !excludeMode)} disabled={!treasury.contributions.length}>
		{excludeMode ? '✓ Fertig' : 'Spieler ausschließen'}
	</button>
	<button onclick={() => (showForm = !showForm)}>+ Beitrag</button>
</div>
{/if}

{#if excludeMode}
	<p class="notice small">
		Wer bei einem Beitrag ausgeschlossen ist, bekommt dort kein Kästchen (leeres Feld) und muss ihn nicht zahlen – auch
		für Beiträge, die schon laufen. Mit „✓ Fertig“ geht es zurück zur Liste.
	</p>
{/if}

{#if showForm}
	<form class="card stack" onsubmit={addContribution}>
		<h3>Neuer Beitrag</h3>
		<div class="form-grid">
			<label class="field">Name <input bind:value={form.name} placeholder="z. B. Beitrag Januar, Saisonbeitrag" required /></label>
			<label class="field">Betrag pro Person (€) <input inputmode="decimal" bind:value={form.amount} placeholder="20,00" required /></label>
			<label class="field">Fällig bis (optional) <input type="date" bind:value={form.due} /></label>
		</div>
		<label class="check">
			<input type="checkbox" bind:checked={form.public} />
			<span>Öffentlich – alle sehen über den Team-Link ohne Login, wer schon bezahlt hat <span class="muted small">(z. B. für die Weihnachtsfeier)</span></span>
		</label>
		<div class="row">
			<button class="primary" type="submit">Anlegen</button>
			<button type="button" onclick={() => (showForm = false)}>Abbrechen</button>
		</div>
	</form>
{/if}

{#if treasury.contributions.length}
	<ContributionMatrix
		members={data.members}
		me={auth.user?.member ?? ''}
		contributions={treasury.contributions}
		transactions={treasury.transactions}
		{excludeMode}
		editable={canManageTreasury()}
		{pending}
		onToggle={toggle}
		onToggleExempt={toggleExempt}
	/>
	<p class="muted small" style="margin-top: .75rem">
		Kästchen anklicken = bezahlt; das bucht den Betrag automatisch in die Kasse. Nochmal klicken storniert die Buchung.
		Leeres Feld = ausgeschlossen. Inaktive (blass) zählen nicht mit.
		{#if publicCount}
			<br />{publicCount === 1 ? '1 Beitrag ist' : `${publicCount} Beiträge sind`} öffentlich: alle sehen über den Team-Link
			(Reiter „Beiträge“), wer bezahlt hat – ohne Login. Ändern unter „Beiträge verwalten“.
		{/if}
	</p>
	{#if canManageTreasury()}
	<details>
		<summary>Beiträge verwalten</summary>
		<div class="card stack">
			{#each treasury.contributions as c (c.id)}
				<div class="row between">
					<span>{c.name} – {euro(c.amount)}</span>
					<span class="row" style="gap: .75rem">
						<label class="check small" title="Über den Team-Link ohne Login sichtbar (wer bezahlt hat)">
							<input type="checkbox" checked={!!c.public} onchange={(e) => setPublic(c, e.currentTarget.checked)} /> öffentlich
						</label>
						<button class="small danger" onclick={() => removeContribution(c)}>Löschen</button>
					</span>
				</div>
			{/each}
		</div>
	</details>
	{/if}
{:else}
	<p class="muted">Noch keine Beiträge. Lege mit „+ Beitrag“ den ersten an, z. B. „Saisonbeitrag 2026/27“ mit 30 €.</p>
{/if}

<style>
	.next {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
		gap: 0.75rem;
		margin-bottom: 1rem;
	}
	.next .card {
		margin: 0;
	}
	.names {
		margin: 0.35rem 0 0;
	}
</style>
