<script lang="ts">
	// Create or edit an event: times (meeting, begin, optional end), deadline, repeat.
	import { pb, errorMessage } from '../pb';
	import { kindLabel, todayInput, WEEKDAYS } from '../format';
	import {
		followingUpdates,
		newSeriesId,
		seriesDates,
		timesOf,
		DEADLINE_HOURS,
		type DeadlineMode,
		timesProblem,
		timesOn,
		type EventTimes,
		type Repeat
	} from '../events';
	import { MSG } from '../validation';
	import FormError from './FormError.svelte';
	import { DEFAULT_ANSWERS } from '../format';
	import type { DefaultAnswer, EventKind, TeamEvent } from '../types';

	let {
		teamId,
		events,
		event = null,
		defaultAnswerTraining = '',
		onDone
	}: {
		teamId: string;
		events: TeamEvent[];
		event?: TeamEvent | null;
		/** Team setting: preset of the default answer for new trainings. */
		defaultAnswerTraining?: DefaultAnswer;
		onDone: () => void;
	} = $props();

	const initial = () => {
		const t: EventTimes = event ? timesOf(event) : {
					date: todayInput(),
					meet: '19:45',
					start: '20:00',
					end: '21:30',
					deadlineMode: 'hours' as DeadlineMode,
					deadlineHours: 24,
					deadlineWeekday: 3,
					deadlineTime: '20:00'
				};
		return {
			title: event?.title ?? 'Training',
			kind: (event?.kind ?? 'training') as EventKind,
			location: event?.location ?? '',
			notes: event?.notes ?? '',
			default_answer: (event ? event.default_answer : defaultAnswerTraining) as DefaultAnswer,
			...t,
			repeat: 'none' as Repeat,
			until: '',
			scope: 'one' as 'one' | 'following'
		};
	};
	let form = $state(initial());
	let busy = $state(false);

	// Only round numbers; an old odd value (e.g. more than a week ahead) stays selectable.
	const hourOptions = $derived(
		DEADLINE_HOURS.includes(form.deadlineHours) ? DEADLINE_HOURS : [...DEADLINE_HOURS, form.deadlineHours].sort((a, b) => a - b)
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

	// New events: the team setting decides for trainings, until the box is ticked by hand.
	let defaultTouched = $state(false);
	function changeKind(kind: EventKind) {
		form.kind = kind;
		if (!event && !defaultTouched) form.default_answer = kind === 'training' ? defaultAnswerTraining : '';
	}

	/** Wrong input is shown right under the fields (same wording as the server's). */
	const problem = $derived.by(() => {
		const times = timesProblem(form);
		if (times) return times;
		if (form.deadlineMode === 'weekday' && !form.deadlineTime) return { field: 'deadline', message: MSG.DEADLINE_TIME };
		if (!event && form.repeat !== 'none') {
			if (!form.until) return { field: 'until', message: MSG.UNTIL_MISSING };
			if (form.until < form.date) return { field: 'until', message: MSG.UNTIL_BEFORE_DATE };
		}
		return null;
	});
	// A missing end date of a series is only pointed out after a save attempt.
	let tried = $state(false);
	// Errors from the server (e.g. no permission) appear in the same place.
	let serverError = $state('');
	const shown = $derived(problem && (problem.message !== MSG.UNTIL_MISSING || tried) ? problem : null);

	async function save(e: SubmitEvent) {
		e.preventDefault();
		tried = true;
		serverError = '';
		if (problem) return;
		busy = true;
		const fields = {
			title: form.title.trim(),
			kind: form.kind,
			location: form.location.trim(),
			notes: form.notes.trim(),
			default_answer: form.default_answer
		};
		const times: EventTimes = {
			date: form.date,
			meet: form.meet,
			start: form.start,
			end: form.end,
			deadlineMode: form.deadlineMode,
			deadlineHours: form.deadlineHours,
			deadlineWeekday: form.deadlineWeekday,
			deadlineTime: form.deadlineTime
		};
		try {
			if (event && event.series && form.scope === 'following') {
				const update = followingUpdates(events, event, fields, times);
				await pb.send('/api/lockerkeeper/events/bulk', {
					method: 'POST',
					body: { update, label: `Terminserie „${fields.title}“ ab ${form.date} geändert` }
				});
			} else if (event) {
				// Only what really changed – imported games keep following the schedule in all other fields.
				const next: Record<string, unknown> = { ...fields, ...timesOn(form.date, times) };
				const before = timesOf(event);
				const same = (['date', 'start', 'deadlineMode', 'deadlineHours', 'deadlineWeekday', 'deadlineTime'] as const).every(
					(k) => before[k] === form[k]
				);
				if (same) delete next.deadline;
				const current = event as unknown as Record<string, unknown>;
				for (const k of Object.keys(next)) if (String(next[k] ?? '').slice(0, 19) === String(current[k] ?? '').slice(0, 19)) delete next[k];
				if (Object.keys(next).length) await pb.collection('events').update(event.id, next);
			} else if (form.repeat === 'none') {
				await pb.collection('events').create({ team: teamId, ...fields, ...timesOn(form.date, times), series: '' });
			} else {
				const series = newSeriesId();
				const create = seriesDates(form.date, form.repeat, form.until).map((d) => ({ ...fields, ...timesOn(d, times), series }));
				await pb.send('/api/lockerkeeper/events/bulk', {
					method: 'POST',
					body: { create, label: `Terminserie „${fields.title}“ angelegt` }
				});
			}
			onDone();
		} catch (err) {
			serverError = errorMessage(err);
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
			<select value={form.kind} onchange={(e) => changeKind(e.currentTarget.value as EventKind)}>
				{#each Object.entries(kindLabel) as [value, label] (value)}<option {value}>{label}</option>{/each}
			</select>
		</label>
		<label class="field">Datum <input type="date" bind:value={form.date} required /></label>
		<label class="field">Treffen (optional) <input type="time" bind:value={form.meet} aria-invalid={shown?.field === 'meet'} /></label>
		<label class="field">Beginn <input type="time" value={form.start} onchange={(e) => changeStart(e.currentTarget.value)} required /></label>
		<label class="field">Ende (optional) <input type="time" bind:value={form.end} aria-invalid={shown?.field === 'end'} /></label>
		<label class="field">
			Antwortfrist
			<select bind:value={form.deadlineMode}>
				<option value="none">keine (bis Beginn)</option>
				<option value="hours">Stunden vorher</option>
				<option value="weekday">fester Wochentag</option>
			</select>
		</label>
		{#if form.deadlineMode === 'hours'}
			<label class="field">
				Stunden vorher
				<select bind:value={form.deadlineHours}>
					{#each hourOptions as h (h)}<option value={h}>{h} Std. vor Beginn</option>{/each}
				</select>
			</label>
		{:else if form.deadlineMode === 'weekday'}
			<label class="field">
				Wochentag
				<select bind:value={form.deadlineWeekday}>
					{#each WEEKDAYS as d, i (d)}<option value={i + 1}>{d}</option>{/each}
				</select>
			</label>
			<label class="field">
				Uhrzeit <input type="time" bind:value={form.deadlineTime} aria-invalid={shown?.field === 'deadline'} />
			</label>
			<p class="muted small" style="grid-column: 1 / -1; margin: 0">
				Abstimmen bis zum letzten {WEEKDAYS[form.deadlineWeekday - 1]} vor dem Termin, {form.deadlineTime || '…'} Uhr{form.repeat !== 'none' || form.scope === 'following' ? ' – für jeden Termin der Serie' : ''}.
			</p>
		{/if}
		<label class="field" style="grid-column: 1 / -1">
			Ort / Adresse (optional)
			<input bind:value={form.location} placeholder="z. B. Rheinauenhalle, Musterstraße 1, 67165 Waldsee" maxlength="300" />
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
				<label class="field">Bis einschließlich <input type="date" bind:value={form.until} aria-invalid={shown?.field === 'until'} /></label>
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

	<label class="field">
		Standard-Antwort
		<select bind:value={form.default_answer} onchange={() => (defaultTouched = true)}>
			{#each DEFAULT_ANSWERS as [value, label] (value)}<option {value}>{label}</option>{/each}
		</select>
	</label>

	<FormError problem={shown ?? (serverError ? { message: serverError } : null)} />

	<div class="row">
		<button class="primary" type="submit" disabled={busy || !!shown}>Speichern</button>
		<button type="button" onclick={onDone}>Abbrechen</button>
	</div>
</form>
