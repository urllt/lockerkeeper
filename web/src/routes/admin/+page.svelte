<script lang="ts">
	import { pb } from '#lib/pb.ts';
	import { admin, act, quick } from '#lib/admin-store.svelte.ts';
	import { cellKey, columnStatus, currentRound, indexChecks, roundCount, rowsOf, type Column } from '#lib/checklist.ts';
	import DutyMatrix from '#lib/components/DutyMatrix.svelte';
	import type { DutyCheck, DutyType, Member } from '#lib/types.ts';

	const data = $derived(admin.data!);
	const rows = $derived(rowsOf(data.members));
	const index = $derived(indexChecks(data.checks));

	let showAllRounds = $state(false);
	let excludeMode = $state(false);
	let busy = $state(false);

	const hasOlderRounds = $derived(data.dutyTypes.some((t) => roundCount(t, data.checks) > 2));

	async function toggle(m: Member, col: Column) {
		if (busy) return;
		busy = true;
		const existing = index.get(cellKey(m.id, col.type.id, col.round));
		if (existing) {
			const ok = await quick(() => pb.collection('duty_checks').delete(existing.id));
			if (ok) data.checks = data.checks.filter((c) => c.id !== existing.id);
		} else {
			const created = await quick(() =>
				pb.collection('duty_checks').create<DutyCheck>({
					team: data.team.id,
					member: m.id,
					duty_type: col.type.id,
					round: col.round,
					done_at: new Date().toISOString().replace('T', ' ')
				})
			);
			if (created) data.checks = [...data.checks, created];
		}
		busy = false;
	}

	async function toggleExclude(m: Member, type: DutyType) {
		const current = m.excluded_duty_types ?? [];
		const next = current.includes(type.id) ? current.filter((id) => id !== type.id) : [...current, type.id];
		const updated = await quick(() => pb.collection('members').update<Member>(m.id, { excluded_duty_types: next }));
		if (updated) data.members = data.members.map((x) => (x.id === m.id ? updated : x));
	}

	function addRound(type: DutyType) {
		act(() => pb.collection('duty_types').update(type.id, { rounds: roundCount(type, data.checks) + 1 }));
	}

	/** The newest round can be removed as long as nobody ticked it yet. */
	function canRemoveRound(type: DutyType) {
		const n = roundCount(type, data.checks);
		return n > 1 && !data.checks.some((c) => c.duty_type === type.id && c.round === n);
	}

	function removeRound(type: DutyType) {
		act(() => pb.collection('duty_types').update(type.id, { rounds: roundCount(type, data.checks) - 1 }));
	}
</script>

{#if !data.dutyTypes.length}
	<p class="notice">Lege unter „Einstellungen“ zuerst Dienste an (z. B. Trikots, Leibchen).</p>
{:else}
	<div class="row between" style="margin-bottom: .75rem">
		<div class="row">
			<button class:primary={excludeMode} onclick={() => (excludeMode = !excludeMode)}>
				{excludeMode ? '✓ Fertig' : 'Spieler ausschließen'}
			</button>
			{#if hasOlderRounds && !excludeMode}
				<label class="check small"><input type="checkbox" bind:checked={showAllRounds} /> alle Runden anzeigen</label>
			{/if}
		</div>
		<div class="row">
			{#each data.dutyTypes as t (t.id)}
				<span class="row" style="gap: 0">
					<button class="small" onclick={() => addRound(t)} title={`Neue Runde für ${t.name} beginnen`}>
						+ Runde {t.icon || t.name}
					</button>
					{#if canRemoveRound(t)}
						<button class="small" onclick={() => removeRound(t)} title={`Letzte (leere) Runde ${t.name} entfernen`}>−</button>
					{/if}
				</span>
			{/each}
		</div>
	</div>

	{#if excludeMode}
		<p class="notice small">
			Wer bei einem Dienst ausgeschlossen ist, bekommt dort kein Kästchen (leeres Feld) und zählt nicht für die Runde.
		</p>
	{/if}

	<DutyMatrix {data} editable {excludeMode} {showAllRounds} onToggle={toggle} onToggleExclude={toggleExclude} />

	<div class="stack" style="margin-top: 1rem">
		{#each data.dutyTypes as t (t.id)}
			{@const round = currentRound(t, rows, data.checks, index)}
			{@const s = columnStatus({ type: t, round, label: '' }, rows, index)}
			<p class="small">
				<strong>{t.icon} {t.name} – Runde {round}:</strong>
				{s.open.length ? `noch offen: ${s.open.map((m) => m.name).join(', ')}` : 'alle erledigt ✓ – Zeit für eine neue Runde'}
			</p>
		{/each}
		<p class="muted small">
			Kästchen anklicken = gewaschen (mit heutigem Datum). Nochmal klicken entfernt den Haken. Inaktive Mitglieder
			werden ausgeblendet (unter „Mitglieder“).
		</p>
	</div>
{/if}
