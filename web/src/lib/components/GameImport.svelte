<script lang="ts">
	// Game schedule import from handball.net and the rules for all imported games (coach only).
	import { pb, errorMessage } from '../pb';
	import { DEFAULT_ANSWERS } from '../format';
	import { isHandballNetTeam, MSG } from '../validation';
	import { showToast } from '../toast.svelte';
	import FormError from './FormError.svelte';
	import type { DefaultAnswer, GameImport } from '../types';

	let { teamId, onImported }: { teamId: string; onImported: () => void } = $props();

	const WEEKDAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];

	let saved = $state<GameImport | null>(null);
	let loaded = $state(false);
	let busy = $state(false);
	let serverError = $state('');
	const empty = () => ({
		url: '',
		deadline_mode: 'weekday' as GameImport['deadline_mode'],
		deadline_weekday: 3,
		deadline_time: '20:00',
		deadline_hours: 24,
		home_meet_minutes: 60 as number | null,
		default_answer: '' as DefaultAnswer
	});
	let form = $state(empty());

	async function load() {
		try {
			const list = await pb.collection('game_imports').getFullList<GameImport>({ filter: pb.filter('team = {:t}', { t: teamId }) });
			saved = list[0] ?? null;
			if (saved) {
				form = {
					url: saved.url,
					deadline_mode: saved.deadline_mode,
					deadline_weekday: saved.deadline_weekday || 3,
					deadline_time: saved.deadline_time || '20:00',
					deadline_hours: saved.deadline_hours || 24,
					home_meet_minutes: saved.home_meet_minutes || null,
					default_answer: saved.default_answer
				};
			}
		} catch (e) {
			showToast(errorMessage(e));
		} finally {
			loaded = true;
		}
	}
	$effect(() => {
		void teamId;
		load();
	});

	// Wrong input: shown under the fields (same wording as the server's).
	let tried = $state(false);
	const problem = $derived.by(() => {
		if (form.url.trim() && !isHandballNetTeam(form.url)) return { field: 'url', message: MSG.IMPORT_BAD_URL };
		if (!form.url.trim() && tried) return { field: 'url', message: MSG.IMPORT_BAD_URL };
		if (form.deadline_mode === 'weekday' && !form.deadline_time) return { field: 'time', message: MSG.IMPORT_DEADLINE_TIME };
		if (form.deadline_mode === 'hours' && !(form.deadline_hours > 0)) return { field: 'hours', message: MSG.IMPORT_DEADLINE_HOURS };
		return null;
	});

	async function save(e: SubmitEvent) {
		e.preventDefault();
		tried = true;
		serverError = '';
		if (problem) return;
		busy = true;
		const body = {
			team: teamId,
			url: form.url.trim(),
			deadline_mode: form.deadline_mode,
			deadline_weekday: form.deadline_weekday,
			deadline_time: form.deadline_mode === 'weekday' ? form.deadline_time : '',
			deadline_hours: form.deadline_mode === 'hours' ? form.deadline_hours : 0,
			home_meet_minutes: form.home_meet_minutes || 0,
			default_answer: form.default_answer
		};
		try {
			saved = saved
				? await pb.collection('game_imports').update<GameImport>(saved.id, body)
				: await pb.collection('game_imports').create<GameImport>(body);
			await run();
		} catch (err) {
			serverError = errorMessage(err);
		} finally {
			busy = false;
		}
	}

	async function run() {
		busy = true;
		serverError = '';
		try {
			await pb.send('/api/lockerkeeper/import/run', { method: 'POST' });
			onImported();
		} catch (err) {
			serverError = errorMessage(err);
		} finally {
			await load();
			busy = false;
		}
	}

	async function remove() {
		if (!saved || !confirm('Import beenden? Bereits importierte Spiele bleiben als Termine erhalten.')) return;
		try {
			await pb.collection('game_imports').delete(saved.id);
			saved = null;
			form = empty();
		} catch (err) {
			showToast(errorMessage(err));
		}
	}

	const lastRun = $derived(
		saved?.last_run
			? new Date(saved.last_run.replace(' ', 'T')).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
			: ''
	);
</script>

<div class="card stack">
	<strong>Spielplan-Import von handball.net</strong>
	<p class="muted small" style="margin: 0">
		Auf handball.net eure Mannschaft öffnen und den Link aus der Adresszeile hier einfügen. Die kommenden Spiele werden
		als Termine angelegt und alle 6 Stunden aktualisiert – auch verlegte Spiele und geänderte Hallen.
	</p>

	{#if loaded}
		<form class="stack" onsubmit={save}>
			<label class="field">
				Link zur Mannschaft
				<input
					bind:value={form.url}
					placeholder="https://www.handball.net/team/12345"
					inputmode="url"
					autocomplete="off"
					aria-invalid={problem?.field === 'url'}
				/>
			</label>

			<div class="form-grid">
				<label class="field">
					Antwortfrist
					<select bind:value={form.deadline_mode}>
						<option value="weekday">fester Wochentag vor dem Spiel</option>
						<option value="hours">Stunden vor Anwurf</option>
						<option value="">keine (bis Anwurf)</option>
					</select>
				</label>
				{#if form.deadline_mode === 'weekday'}
					<label class="field">
						Wochentag
						<select bind:value={form.deadline_weekday}>
							{#each WEEKDAYS as d, i (d)}<option value={i + 1}>{d}</option>{/each}
						</select>
					</label>
					<label class="field">Uhrzeit <input type="time" bind:value={form.deadline_time} aria-invalid={problem?.field === 'time'} /></label>
				{:else if form.deadline_mode === 'hours'}
					<label class="field">
						Stunden vorher
						<input type="number" min="1" max="336" bind:value={form.deadline_hours} aria-invalid={problem?.field === 'hours'} />
					</label>
				{/if}
			</div>
			{#if form.deadline_mode === 'weekday'}
				<p class="muted small" style="margin: 0">
					Der letzte {WEEKDAYS[form.deadline_weekday - 1]} vor dem Spiel um {form.deadline_time || '…'} Uhr – egal, an welchem Tag gespielt wird.
				</p>
			{/if}

			<div class="form-grid">
				<label class="field">
					Treffpunkt bei Heimspielen
					<span class="row" style="gap: .4rem; flex-wrap: nowrap">
						<input type="number" min="0" max="600" step="5" bind:value={form.home_meet_minutes} placeholder="–" style="width: 6rem" />
						<span class="muted small">Min. vor Anwurf</span>
					</span>
				</label>
				<label class="field">
					Standard-Antwort
					<select bind:value={form.default_answer}>
						{#each DEFAULT_ANSWERS as [value, label] (value)}<option {value}>{label}</option>{/each}
					</select>
				</label>
			</div>
			<p class="muted small" style="margin: 0">
				Auswärtsspiele bekommen keinen Treffpunkt, aber immer die Halle mit Adresse. Die Regeln gelten für alle kommenden
				importierten Spiele; was du bei einem Spiel von Hand änderst, überschreibt der Import nicht.
			</p>

			<FormError problem={problem ?? (serverError ? { message: serverError } : null)} />

			<div class="row">
				<button class="primary small" type="submit" disabled={busy || !!problem}>
					{busy ? 'Wird importiert …' : saved ? 'Speichern & aktualisieren' : 'Speichern & importieren'}
				</button>
				{#if saved}
					<button class="small" type="button" onclick={run} disabled={busy}>Jetzt aktualisieren</button>
					<button class="small danger" type="button" onclick={remove} disabled={busy}>Import beenden</button>
				{/if}
			</div>
		</form>

		{#if saved?.last_run}
			<p class="small" style="margin: 0">
				{#if saved.team_name}<strong>{saved.team_name}</strong> · {/if}
				<span class="muted">zuletzt aktualisiert {lastRun} Uhr</span>
				{#if saved.last_error}
					<br /><span class="error">Fehler: {saved.last_error}</span>
				{:else if saved.last_result}
					<br /><span class="muted">{saved.last_result}</span>
				{/if}
			</p>
		{/if}
	{/if}
</div>
