<script lang="ts">
	// Create or edit an event: times (meeting, begin, optional end), deadline, repeat.
	import { pb, errorMessage } from '../pb';
	import { kindLabel, todayInput } from '../format';
	import { showToast } from '../toast.svelte';
	import {
		followingUpdates,
		newSeriesId,
		seriesDates,
		timesError,
		timesOf,
		timesOn,
		type EventTimes,
		type Repeat
	} from '../events';
	import type { EventKind, TeamEvent } from '../types';

	let {
		teamId,
		events,
		event = null,
		onDone
	}: { teamId: string; events: TeamEvent[]; event?: TeamEvent | null; onDone: () => void } = $props();

	const DEADLINES = [0, 1, 2, 3, 6, 12, 24, 48, 72];

	const initial = () => {
		const t: EventTimes = event ? timesOf(event) : { date: todayInput(), meet: '19:45', start: '20:00', end: '21:30', deadlineHours: 24 };
		return {
			title: event?.title ?? 'Training',
			kind: (event?.kind ?? 'training') as EventKind,
			location: event?.location ?? '',
			address: event?.address ?? '',
			notes: event?.notes ?? '',
			...t,
			repeat: 'none' as Repeat,
			until: '',
			scope: 'one' as 'one' | 'following'
		};
	};
	let form = $state(initial());
	let busy = $state(false);

	const deadlineOptions = $derived(
		DEADLINES.includes(form.deadlineHours) ? DEADLINES : [...DEADLINES, form.deadlineHours].sort((a, b) => a - b)
	);
	/** Changing the begin moves meeting time and end along (same gaps). */
	const minutes = (t: string) => (t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : NaN);
	const clock = (m: number) => {
		const v = ((m % 1440) + 1440) % 1440;
		return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
	};
	function changeStart(value: string) {
		const delta = minutes(value) - minutes(form.start);
		if (!isNaN(delta)) {
			if (form.meet) form.meet = clock(minutes(form.meet) + delta);
			if (form.end) form.end = clock(minutes(form.end) + delta);
		}
		form.start = value;
	}

	const count = $derived(form.repeat === 'none' ? 1 : seriesDates(form.date, form.repeat, form.until).length);

	async function save(e: SubmitEvent) {
		e.preventDefault();
		const problem = timesError(form);
		if (problem) return showToast(problem);
		if (form.repeat !== 'none' && !form.until) return showToast('Bitte gib an, bis wann der Termin wiederholt wird.');
		busy = true;
		const fields = {
			title: form.title.trim(),
			kind: form.kind,
			location: form.location.trim(),
			address: form.address.trim(),
			notes: form.notes.trim()
		};
		const times: EventTimes = { date: form.date, meet: form.meet, start: form.start, end: form.end, deadlineHours: form.deadlineHours };
		try {
			if (event && event.series && form.scope === 'following') {
				const update = followingUpdates(events, event, fields, times);
				await pb.send('/api/team-duty/events/bulk', {
					method: 'POST',
					body: { update, label: `Terminserie „${fields.title}“ ab ${form.date} geändert` }
				});
			} else if (event) {
				await pb.collection('events').update(event.id, { ...fields, ...timesOn(form.date, times) });
			} else if (form.repeat === 'none') {
				await pb.collection('events').create({ team: teamId, ...fields, ...timesOn(form.date, times), series: '' });
			} else {
				const series = newSeriesId();
				const create = seriesDates(form.date, form.repeat, form.until).map((d) => ({ ...fields, ...timesOn(d, times), series }));
				await pb.send('/api/team-duty/events/bulk', {
					method: 'POST',
					body: { create, label: `Terminserie „${fields.title}“ angelegt` }
				});
			}
			onDone();
		} catch (err) {
			showToast(errorMessage(err));
		} finally {
			busy = false;
		}
	}
</script>

<form class="card stack" onsubmit={save}>
	<h3>{event ? 'Termin bearbeiten' : 'Neuer Termin'}</h3>
	<div class="form-grid">
		<label class="field" style="grid-column: span 2">Titel <input bind:value={form.title} required maxlength="120" /></label>
		<label class="field">
			Art
			<select bind:value={form.kind}>
				{#each Object.entries(kindLabel) as [value, label] (value)}<option {value}>{label}</option>{/each}
			</select>
		</label>
		<label class="field">Datum <input type="date" bind:value={form.date} required /></label>
		<label class="field">Treffen (optional) <input type="time" bind:value={form.meet} /></label>
		<label class="field">Beginn <input type="time" value={form.start} onchange={(e) => changeStart(e.currentTarget.value)} required /></label>
		<label class="field">Ende (optional) <input type="time" bind:value={form.end} min={form.start} /></label>
		<label class="field">
			Antwortfrist
			<select bind:value={form.deadlineHours}>
				{#each deadlineOptions as h (h)}
					<option value={h}>{h === 0 ? 'keine (bis Beginn)' : `${h} Std. vor Beginn`}</option>
				{/each}
			</select>
		</label>
		<label class="field" style="grid-column: span 2">Ort <input bind:value={form.location} placeholder="z. B. Sporthalle am Park" maxlength="200" /></label>
		<label class="field" style="grid-column: span 2">
			Adresse (optional)
			<input bind:value={form.address} placeholder="z. B. Parkstraße 5, 67059 Ludwigshafen" maxlength="300" autocomplete="street-address" />
		</label>
		<label class="field" style="grid-column: 1 / -1">
			Hinweise (optional)
			<textarea class="input" rows="2" maxlength="1000" bind:value={form.notes} placeholder="z. B. Hallenschuhe mitbringen"></textarea>
		</label>
	</div>

	{#if !event}
		<div class="form-grid">
			<label class="field">
				Wiederholen
				<select bind:value={form.repeat}>
					<option value="none">nicht wiederholen</option>
					<option value="weekly">jede Woche</option>
					<option value="biweekly">alle 2 Wochen</option>
				</select>
			</label>
			{#if form.repeat !== 'none'}
				<label class="field">bis einschließlich <input type="date" bind:value={form.until} min={form.date} required /></label>
				<p class="muted small" style="align-self: end; margin: 0">{count} Termine</p>
			{/if}
		</div>
	{:else if event.series}
		<div class="row small">
			<span class="muted">Dieser Termin gehört zu einer Serie. Ändern:</span>
			<label class="check"><input type="radio" value="one" bind:group={form.scope} /> nur diesen Termin</label>
			<label class="check"><input type="radio" value="following" bind:group={form.scope} /> diesen und alle folgenden</label>
		</div>
	{/if}

	<div class="row">
		<button class="primary" type="submit" disabled={busy}>Speichern</button>
		<button type="button" onclick={onDone}>Abbrechen</button>
	</div>
</form>
