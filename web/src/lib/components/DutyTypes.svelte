<script lang="ts">
	// Columns of the duty list: add, rename, sort, delete (Trainer and Kassenwart).
	import { pb } from '../pb';
	import { act } from '../admin-store.svelte';
	import type { DutyType } from '../types';

	let { teamId, dutyTypes }: { teamId: string; dutyTypes: DutyType[] } = $props();

	const KINDS = [
		['', 'Reihum'],
		['list', 'Merkliste']
	] as const;

	let newType = $state({ name: '', icon: '', kind: '' as '' | 'list' });
	async function addType(e: SubmitEvent) {
		e.preventDefault();
		const sort = Math.max(0, ...dutyTypes.map((t) => t.sort)) + 1;
		const ok = await act(() =>
			pb.collection('duty_types').create({ team: teamId, name: newType.name.trim(), icon: newType.icon.trim(), sort, rounds: 1, kind: newType.kind })
		);
		if (ok) newType = { name: '', icon: '', kind: '' };
	}

	function updateType(t: DutyType, patch: Partial<DutyType>) {
		act(() => pb.collection('duty_types').update(t.id, patch));
	}

	/**
	 * Reihum ↔ Merkliste: the meaning of the entries flips (tick = done vs. tick = still open),
	 * so the existing ones are deleted after asking.
	 */
	async function changeKind(t: DutyType, kind: '' | 'list', select: HTMLSelectElement) {
		const target = kind === 'list' ? 'Merkliste (nur wer auf der Liste steht, z. B. wer noch einen Kasten Bier schuldet)' : 'Dienst reihum';
		if (!confirm(`„${t.name}“ zur ${target} machen? Die bisherigen Einträge dieses Dienstes werden gelöscht.`)) {
			select.value = t.kind === 'list' ? 'list' : '';
			return;
		}
		act(async () => {
			const old = await pb.collection('duty_checks').getFullList({ filter: pb.filter('duty_type = {:t}', { t: t.id }), fields: 'id' });
			for (const c of old) await pb.collection('duty_checks').delete(c.id);
			await pb.collection('duty_types').update(t.id, { kind, rounds: 1 });
		});
	}

	function removeType(t: DutyType) {
		if (!confirm(`Dienst „${t.name}“ löschen? Alle Haken für diesen Dienst werden mitgelöscht.`)) return;
		act(() => pb.collection('duty_types').delete(t.id));
	}

	function move(t: DutyType, dir: -1 | 1) {
		const i = dutyTypes.indexOf(t);
		const other = dutyTypes[i + dir];
		if (!other) return;
		act(async () => {
			await pb.collection('duty_types').update(t.id, { sort: other.sort });
			await pb.collection('duty_types').update(other.id, { sort: t.sort === other.sort ? t.sort + dir : t.sort });
		});
	}
</script>

<h2>Dienste bearbeiten</h2>
<div class="card stack">
	{#each dutyTypes as t, i (t.id)}
		<div class="row">
			<input value={t.icon} style="width: 3.5rem; text-align: center" aria-label="Symbol"
				onchange={(e) => updateType(t, { icon: e.currentTarget.value.trim() })} />
			<input class="grow" value={t.name} aria-label="Name"
				onchange={(e) => e.currentTarget.value.trim() && updateType(t, { name: e.currentTarget.value.trim() })} />
			<select value={t.kind === 'list' ? 'list' : ''} aria-label={`Art von ${t.name}`}
				onchange={(e) => changeKind(t, e.currentTarget.value as '' | 'list', e.currentTarget)}>
				{#each KINDS as [value, label] (value)}<option {value}>{label}</option>{/each}
			</select>
			<button class="small" disabled={i === 0} onclick={() => move(t, -1)} title="Nach oben">↑</button>
			<button class="small" disabled={i === dutyTypes.length - 1} onclick={() => move(t, 1)} title="Nach unten">↓</button>
			<button class="small danger" onclick={() => removeType(t)} title="Löschen">✕</button>
		</div>
	{/each}
	<form class="row" onsubmit={addType}>
		<input bind:value={newType.icon} placeholder="🧴" style="width: 3.5rem; text-align: center" aria-label="Symbol" />
		<input class="grow" bind:value={newType.name} placeholder="Neuer Dienst, z. B. Getränke" required aria-label="Name" />
		<select bind:value={newType.kind} aria-label="Art">
			{#each KINDS as [value, label] (value)}<option {value}>{label}</option>{/each}
		</select>
		<button type="submit">Hinzufügen</button>
	</form>
	<p class="muted small" style="margin: 0">
		<strong>Reihum</strong>: alle kommen der Reihe nach dran, Runde für Runde. <strong>Merkliste</strong>: zeigt nur, wer
		draufsteht – z. B. „Bier offen“: wer noch einen Kasten mitbringen muss.
	</p>
</div>
