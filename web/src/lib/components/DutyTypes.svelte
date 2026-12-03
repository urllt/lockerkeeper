<script lang="ts">
	// Columns of the duty list: add, rename, sort, delete (Trainer and Kassenwart).
	import { pb } from '../pb';
	import { act } from '../admin-store.svelte';
	import type { DutyType } from '../types';

	let { teamId, dutyTypes }: { teamId: string; dutyTypes: DutyType[] } = $props();

	let newType = $state({ name: '', icon: '' });
	async function addType(e: SubmitEvent) {
		e.preventDefault();
		const sort = Math.max(0, ...dutyTypes.map((t) => t.sort)) + 1;
		const ok = await act(() =>
			pb.collection('duty_types').create({ team: teamId, name: newType.name.trim(), icon: newType.icon.trim(), sort, rounds: 1 })
		);
		if (ok) newType = { name: '', icon: '' };
	}

	function updateType(t: DutyType, patch: Partial<DutyType>) {
		act(() => pb.collection('duty_types').update(t.id, patch));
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
	<p class="muted small">Spalten der Dienstliste – Symbol und Name ändern, sortieren, löschen oder neue hinzufügen.</p>
	{#each dutyTypes as t, i (t.id)}
		<div class="row">
			<input value={t.icon} style="width: 3.5rem; text-align: center" aria-label="Symbol"
				onchange={(e) => updateType(t, { icon: e.currentTarget.value.trim() })} />
			<input class="grow" value={t.name} aria-label="Name"
				onchange={(e) => e.currentTarget.value.trim() && updateType(t, { name: e.currentTarget.value.trim() })} />
			<button class="small" disabled={i === 0} onclick={() => move(t, -1)} title="Nach oben">↑</button>
			<button class="small" disabled={i === dutyTypes.length - 1} onclick={() => move(t, 1)} title="Nach unten">↓</button>
			<button class="small danger" onclick={() => removeType(t)} title="Löschen">✕</button>
		</div>
	{/each}
	<form class="row" onsubmit={addType}>
		<input bind:value={newType.icon} placeholder="🧴" style="width: 3.5rem; text-align: center" aria-label="Symbol" />
		<input class="grow" bind:value={newType.name} placeholder="Neuer Dienst, z. B. Getränke" required aria-label="Name" />
		<button type="submit">Hinzufügen</button>
	</form>
</div>
