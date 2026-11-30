<script lang="ts">
	import { pb } from '#lib/pb.ts';
	import { admin, act } from '#lib/admin-store.svelte.ts';
	import {
		addDaysInput,
		formatDate,
		formatDateTime,
		fromInputParts,
		kindIcon,
		kindLabel,
		toDate,
		toInputParts,
		todayInput
	} from '#lib/format.ts';
	import type { EventKind, TeamEvent } from '#lib/types.ts';
	import { isStaff } from '#lib/auth.svelte.ts';

	const data = $derived(admin.data!);

	let showPast = $state(false);
	const cutoff = Date.now() - 24 * 3600 * 1000;
	const visibleEvents = $derived(
		showPast ? [...data.events].reverse() : data.events.filter((e) => toDate(e.start).getTime() >= cutoff)
	);

	const emptyForm = () => ({
		id: '',
		title: '',
		kind: 'game' as EventKind,
		date: todayInput(),
		time: '18:00',
		location: '',
		home: true,
		repeat: 1
	});
	let form = $state(emptyForm());
	let showForm = $state(false);

	function editEvent(e: TeamEvent) {
		const { date, time } = toInputParts(e.start);
		form = { id: e.id, title: e.title, kind: e.kind, date, time, location: e.location, home: e.home, repeat: 1 };
		showForm = true;
		scrollTo({ top: 0, behavior: 'smooth' });
	}

	async function saveEvent(ev: SubmitEvent) {
		ev.preventDefault();
		const base = { team: data.team.id, title: form.title.trim(), kind: form.kind, location: form.location.trim(), home: form.home };
		const ok = await act(async () => {
			if (form.id) {
				await pb.collection('events').update(form.id, { ...base, start: fromInputParts(form.date, form.time) });
			} else {
				const n = Math.min(Math.max(1, Number(form.repeat) || 1), 52);
				for (let i = 0; i < n; i++) {
					await pb.collection('events').create({ ...base, start: fromInputParts(addDaysInput(form.date, i * 7), form.time) });
				}
			}
		});
		if (ok) {
			form = emptyForm();
			showForm = false;
		}
	}

	function deleteEvent(e: TeamEvent) {
		if (!confirm(`„${e.title}“ am ${formatDate(e.start)} löschen?`)) return;
		act(() => pb.collection('events').delete(e.id));
	}
</script>

{#if showForm}
	<form class="card stack" onsubmit={saveEvent}>
		<h3>{form.id ? 'Termin bearbeiten' : 'Neuer Termin'}</h3>
		<div class="form-grid">
			<label class="field" style="grid-column: 1 / -1">
				Titel <input bind:value={form.title} placeholder="z. B. Heimspiel gegen TV Musterstadt" required />
			</label>
			<label class="field">
				Art
				<select bind:value={form.kind}>
					{#each Object.entries(kindLabel) as [value, label] (value)}<option {value}>{label}</option>{/each}
				</select>
			</label>
			<label class="field">Datum <input type="date" bind:value={form.date} required /></label>
			<label class="field">Uhrzeit <input type="time" bind:value={form.time} required /></label>
			<label class="field">Ort <input bind:value={form.location} placeholder="Halle" /></label>
			{#if !form.id}
				<label class="field">
					Wöchentlich wiederholen
					<input type="number" min="1" max="52" bind:value={form.repeat} title="Anzahl Termine" />
				</label>
			{/if}
			{#if form.kind === 'game'}
				<label class="check"><input type="checkbox" bind:checked={form.home} /> Heimspiel</label>
			{/if}
		</div>
		<div class="row">
			<button class="primary" type="submit">Speichern</button>
			<button type="button" onclick={() => ((showForm = false), (form = emptyForm()))}>Abbrechen</button>
		</div>
	</form>
{:else if isStaff()}
	<div class="row">
		<button class="primary" onclick={() => (showForm = true)}>+ Termin</button>
	</div>
{/if}

<div class="row between">
	<h2>{showPast ? 'Alle Termine' : 'Kommende Termine'}</h2>
	<label class="check small"><input type="checkbox" bind:checked={showPast} /> auch vergangene</label>
</div>

{#each visibleEvents as e (e.id)}
	<div class="card">
		<div class="row between">
			<div>
				<h3>{kindIcon[e.kind]} {e.title}</h3>
				<div class="muted small">
					{formatDateTime(e.start)} · {kindLabel[e.kind]}{#if e.kind === 'game'} · {e.home ? 'Heim' : 'Auswärts'}{/if}{#if e.location} · {e.location}{/if}
				</div>
			</div>
			{#if isStaff()}
				<div class="row">
					<button class="small" onclick={() => editEvent(e)}>Bearbeiten</button>
					<button class="small danger" onclick={() => deleteEvent(e)}>Löschen</button>
				</div>
			{/if}
		</div>
	</div>
{:else}
	<p class="muted">Noch keine Termine.</p>
{/each}
