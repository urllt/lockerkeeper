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
	import { dutyIndex } from '#lib/team-data.ts';
	import type { Duty, DutyType, EventKind, PlannedDuty, TeamEvent } from '#lib/types.ts';

	const data = $derived(admin.data!);
	const index = $derived(dutyIndex(data.duties));
	const memberName = $derived(new Map(data.members.map((m) => [m.id, m.name])));
	const activeMembers = $derived(data.members.filter((m) => m.active));

	let showPast = $state(false);
	const cutoff = Date.now() - 24 * 3600 * 1000;
	const visibleEvents = $derived(
		showPast ? [...data.events].reverse() : data.events.filter((e) => toDate(e.start).getTime() >= cutoff)
	);

	// ---- Event form (create + edit) ---------------------------------------------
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
		await act(async () => {
			if (form.id) {
				await pb.collection('events').update(form.id, { ...base, start: fromInputParts(form.date, form.time) });
			} else {
				const n = Math.min(Math.max(1, Number(form.repeat) || 1), 52);
				for (let i = 0; i < n; i++) {
					await pb.collection('events').create({ ...base, start: fromInputParts(addDaysInput(form.date, i * 7), form.time) });
				}
			}
		});
		if (!admin.error) {
			form = emptyForm();
			showForm = false;
		}
	}

	function deleteEvent(e: TeamEvent) {
		if (!confirm(`„${e.title}“ am ${formatDate(e.start)} löschen? Zugehörige Dienste werden ebenfalls gelöscht.`)) return;
		act(() => pb.collection('events').delete(e.id));
	}

	// ---- Duty assignment ----------------------------------------------------------
	function assign(e: TeamEvent, t: DutyType, memberId: string) {
		const existing = index.get(`${e.id}|${t.id}`);
		act(async () => {
			if (!memberId && existing) await pb.collection('duties').delete(existing.id);
			else if (memberId && existing) await pb.collection('duties').update(existing.id, { member: memberId });
			else if (memberId)
				await pb.collection('duties').create({
					team: data.team.id,
					event: e.id,
					duty_type: t.id,
					member: memberId,
					status: 'planned'
				});
		});
	}

	function toggleDone(d: Duty) {
		act(() => pb.collection('duties').update(d.id, { status: d.status === 'done' ? 'planned' : 'done' }));
	}

	// ---- Rotation -------------------------------------------------------------------
	let rotFrom = $state(todayInput());
	let rotTo = $state(addDaysInput(todayInput(), 90));
	let rotTypes = $state<string[]>([]);
	let rotKinds = $state<EventKind[]>(['game']);
	let preview = $state<PlannedDuty[] | null>(null);
	let rotBusy = $state(false);
	let rotMessage = $state('');

	$effect(() => {
		if (rotTypes.length === 0 && data.dutyTypes.length) rotTypes = data.dutyTypes.map((t) => t.id);
	});

	async function rotation(dryRun: boolean) {
		rotBusy = true;
		rotMessage = '';
		try {
			const res = await pb.send<{ created: number; planned: PlannedDuty[] }>('/api/team-duty/rotation', {
				method: 'POST',
				body: {
					from: fromInputParts(rotFrom, '00:00'),
					to: fromInputParts(rotTo, '23:59'),
					duty_types: rotTypes,
					kinds: rotKinds,
					dry_run: dryRun
				}
			});
			if (dryRun) {
				preview = res.planned;
				if (!res.planned.length) rotMessage = 'Im Zeitraum ist schon alles eingeteilt (oder es gibt keine aktiven Mitglieder).';
			} else {
				preview = null;
				rotMessage = `${res.created} Dienste eingeteilt.`;
				await act(async () => {});
			}
		} catch (e) {
			rotMessage = `Fehler: ${(e as Error).message}`;
		} finally {
			rotBusy = false;
		}
	}

	const eventById = $derived(new Map(data.events.map((e) => [e.id, e])));
	const typeById = $derived(new Map(data.dutyTypes.map((t) => [t.id, t])));
</script>

<!-- Event form -->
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
			<label class="check"><input type="checkbox" bind:checked={form.home} /> Heimspiel</label>
		</div>
		<div class="row">
			<button class="primary" type="submit">Speichern</button>
			<button type="button" onclick={() => ((showForm = false), (form = emptyForm()))}>Abbrechen</button>
		</div>
	</form>
{:else}
	<div class="row">
		<button class="primary" onclick={() => (showForm = true)}>+ Termin</button>
	</div>
{/if}

<!-- Rotation -->
<details>
	<summary>🔄 Dienste automatisch einteilen</summary>
	<div class="card stack">
		<p class="muted small">
			Füllt alle noch offenen Dienste im Zeitraum (standardmäßig nur bei Spielen). Dran ist, wer diesen Dienst am längsten nicht mehr hatte.
			Bestehende Einteilungen bleiben unverändert. Inaktive Mitglieder werden übersprungen.
		</p>
		<div class="form-grid">
			<label class="field">Von <input type="date" bind:value={rotFrom} /></label>
			<label class="field">Bis <input type="date" bind:value={rotTo} /></label>
		</div>
		<div class="row">
			<span class="muted small">Dienste:</span>
			{#each data.dutyTypes as t (t.id)}
				<label class="check"><input type="checkbox" value={t.id} bind:group={rotTypes} /> {t.icon} {t.name}</label>
			{/each}
		</div>
		<div class="row">
			<span class="muted small">Für:</span>
			{#each Object.entries(kindLabel) as [value, label] (value)}
				<label class="check"><input type="checkbox" {value} bind:group={rotKinds} /> {label}</label>
			{/each}
		</div>
		<div class="row">
			<button onclick={() => rotation(true)} disabled={rotBusy || !rotTypes.length || !rotKinds.length}>Vorschau</button>
			{#if preview?.length}
				<button class="primary" onclick={() => rotation(false)} disabled={rotBusy}>{preview.length} Dienste übernehmen</button>
			{/if}
		</div>
		{#if rotMessage}<p class="notice">{rotMessage}</p>{/if}
		{#if preview?.length}
			<table>
				<thead><tr><th>Termin</th><th>Dienst</th><th>Wer</th></tr></thead>
				<tbody>
					{#each preview as p (p.event + p.duty_type)}
						{@const e = eventById.get(p.event)}
						<tr>
							<td>{e ? `${formatDate(e.start)} – ${e.title}` : p.event}</td>
							<td>{typeById.get(p.duty_type)?.icon} {typeById.get(p.duty_type)?.name}</td>
							<td>{memberName.get(p.member)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{/if}
	</div>
</details>

<!-- Events -->
<div class="row between">
	<h2>{showPast ? 'Alle Termine' : 'Kommende Termine'}</h2>
	<label class="check small"><input type="checkbox" bind:checked={showPast} /> auch vergangene</label>
</div>

{#if !visibleEvents.length}
	<p class="muted">Noch keine Termine. Lege oben einen an.</p>
{/if}

{#each visibleEvents as e (e.id)}
	<div class="card">
		<div class="row between">
			<div>
				<h3>{kindIcon[e.kind]} {e.title}</h3>
				<div class="muted small">
					{formatDateTime(e.start)} · {kindLabel[e.kind]}{#if e.location} · {e.location}{/if}{#if e.kind === 'game'} · {e.home ? 'Heim' : 'Auswärts'}{/if}
				</div>
			</div>
			<div class="row">
				<button class="small" onclick={() => editEvent(e)}>Bearbeiten</button>
				<button class="small danger" onclick={() => deleteEvent(e)}>Löschen</button>
			</div>
		</div>
		{#each data.dutyTypes as t (t.id)}
			{@const d = index.get(`${e.id}|${t.id}`)}
			<div class="duty" class:done={d?.status === 'done'}>
				<span class="grow">{t.icon} {t.name}</span>
				<select value={d?.member ?? ''} onchange={(ev) => assign(e, t, ev.currentTarget.value)} aria-label={`${t.name} für ${e.title}`}>
					<option value="">– niemand –</option>
					{#each data.members as m (m.id)}
						{#if m.active || m.id === d?.member}<option value={m.id}>{m.name}{m.active ? '' : ' (inaktiv)'}</option>{/if}
					{/each}
				</select>
				{#if d}
					<label class="check small" title="Erledigt">
						<input type="checkbox" checked={d.status === 'done'} onchange={() => toggleDone(d)} /> erledigt
					</label>
				{/if}
			</div>
		{/each}
		{#if !data.dutyTypes.length}
			<p class="muted small">Lege unter „Einstellungen“ zuerst Dienste an (z. B. Trikots waschen).</p>
		{/if}
	</div>
{/each}

{#if !activeMembers.length}
	<p class="notice">Tipp: Lege unter „Mitglieder“ die Spieler:innen an, damit du Dienste einteilen kannst.</p>
{/if}
