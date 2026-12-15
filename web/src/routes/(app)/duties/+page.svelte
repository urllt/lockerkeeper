<script lang="ts">
	import { pb } from '#lib/pb.ts';
	import { admin, act, quick } from '#lib/admin-store.svelte.ts';
	import { cellKey, indexChecks, rotations, roundCount, type Column } from '#lib/checklist.ts';
	import DutyMatrix from '#lib/components/DutyMatrix.svelte';
	import NextUp from '#lib/components/NextUp.svelte';
	import DutyTypes from '#lib/components/DutyTypes.svelte';
	import { auth, isStaff } from '#lib/auth.svelte.ts';
	import type { DutyCheck, DutyType, Member } from '#lib/types.ts';

	const data = $derived(admin.data!);
	const index = $derived(indexChecks(data.checks));

	let excludeMode = $state(false);
	// Cells being saved right now – several boxes can be ticked quickly one after another.
	let pending = $state(new Set<string>());


	async function toggle(m: Member, col: Column) {
		const key = cellKey(m.id, col.type.id, col.round);
		if (pending.has(key)) return; // this box is still being saved
		pending = new Set(pending).add(key);
		const existing = index.get(key);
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
		const next = new Set(pending);
		next.delete(key);
		pending = next;
	}

	async function toggleExclude(m: Member, type: DutyType) {
		const current = m.excluded_duty_types ?? [];
		const next = current.includes(type.id) ? current.filter((id) => id !== type.id) : [...current, type.id];
		const updated = await quick(() => pb.collection('members').update<Member>(m.id, { excluded_duty_types: next }));
		if (updated) data.members = data.members.map((x) => (x.id === m.id ? updated : x));
	}

	// Merkliste ("Bier offen"): an entry is a duty_check in round 1, crossing off deletes it.
	function listAdd(type: DutyType, memberId: string) {
		act(() =>
			pb.collection('duty_checks').create({ team: data.team.id, duty_type: type.id, member: memberId, round: 1, done_at: new Date().toISOString() })
		);
	}
	function listRemove(type: DutyType, check: DutyCheck, member: Member) {
		if (!confirm(`${member.name} von der Liste „${type.name}“ streichen (erledigt)?`)) return;
		act(() => pb.collection('duty_checks').delete(check.id));
	}

	function addRound(type: DutyType) {
		act(() => pb.collection('duty_types').update(type.id, { rounds: roundCount(type, data.checks) + 1 }));
	}

	/** The newest round can always be removed, as long as one round is left. */
	const canRemoveRound = (type: DutyType) => roundCount(type, data.checks) > 1;

	function removeRound(type: DutyType) {
		const n = roundCount(type, data.checks);
		const ticks = data.checks.filter((c) => c.duty_type === type.id && c.round === n);
		const question = ticks.length
			? `Runde ${n} von „${type.name}“ entfernen? ${ticks.length === 1 ? 'Das Häkchen' : `Die ${ticks.length} Häkchen`} in dieser Runde ${ticks.length === 1 ? 'wird' : 'werden'} gelöscht.`
			: `Runde ${n} von „${type.name}“ entfernen?`;
		if (!confirm(question)) return;
		act(async () => {
			for (const c of ticks) await pb.collection('duty_checks').delete(c.id);
			await pb.collection('duty_types').update(type.id, { rounds: n - 1 });
		});
	}
</script>

{#if !data.dutyTypes.length}
	<p class="notice">Es sind noch keine Dienste angelegt{isStaff() ? ' – lege unten den ersten an.' : '.'}</p>
{:else}
	<NextUp {data} me={auth.user?.member ?? ''} editable={isStaff()} onListAdd={listAdd} onListRemove={listRemove} />

	{#if rotations(data.dutyTypes).length}
	{#if isStaff()}
	<div class="row between" style="margin-bottom: .75rem">
		<div class="row">
			<button class:primary={excludeMode} onclick={() => (excludeMode = !excludeMode)}>
				{excludeMode ? '✓ Fertig' : 'Spieler ausschließen'}
			</button>
		</div>
		<div class="row">
			{#each rotations(data.dutyTypes) as t (t.id)}
				<span class="row" style="gap: 0">
					<button class="small" onclick={() => addRound(t)} title={`Neue Runde für ${t.name} beginnen`}>
						+ Runde {t.icon || t.name}
					</button>
					{#if canRemoveRound(t)}
						<button
							class="small"
							onclick={() => removeRound(t)}
							title={`Letzte Runde ${t.name} entfernen`}
							aria-label={`Letzte Runde ${t.name} entfernen`}>−</button
						>
					{/if}
				</span>
			{/each}
		</div>
	</div>
	{/if}

	{#if excludeMode}
		<p class="notice small">Wer ausgeschlossen ist, bekommt kein Kästchen und zählt nicht für die Runde.</p>
	{/if}

	<DutyMatrix {data} me={auth.user?.member ?? ''} editable={isStaff()} {excludeMode} {pending} onToggle={toggle} onToggleExclude={toggleExclude} />

	{#if !isStaff()}
		<p class="muted small" style="margin-top: .75rem">Abhaken können nur Trainer und Kassenwart.</p>
	{/if}
	{/if}
{/if}

{#if isStaff()}
	<DutyTypes teamId={data.team.id} dutyTypes={data.dutyTypes} />
{/if}
