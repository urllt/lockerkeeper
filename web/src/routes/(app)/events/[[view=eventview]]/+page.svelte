<script lang="ts">
	// Events: list (/events), month calendar (/events/calendar) and absences (/events/absences);
	// answers (yes / maybe / no), series, calendar subscription.
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { pb, errorMessage } from '#lib/pb.ts';
	import { admin, reload } from '#lib/admin-store.svelte.ts';
	import { auth, isCoach } from '#lib/auth.svelte.ts';
	import { showToast } from '#lib/toast.svelte.ts';
	import { followingIds } from '#lib/events.ts';
	import { toDate } from '#lib/format.ts';
	import EventCard from '#lib/components/EventCard.svelte';
	import EventForm from '#lib/components/EventForm.svelte';
	import MonthCalendar from '#lib/components/MonthCalendar.svelte';
	import Absences from '#lib/components/Absences.svelte';
	import type { Attendance, AttendanceReason, EventGuest, TeamEvent } from '#lib/types.ts';

	const data = $derived(admin.data!);

	const view = $derived(page.params.view ?? 'list');
	const views = [
		{ id: 'list', label: 'Liste', href: resolve('/(app)/events/[[view=eventview]]', {}) },
		{ id: 'calendar', label: 'Kalender', href: resolve('/(app)/events/[[view=eventview]]', { view: 'calendar' }) },
		{ id: 'absences', label: 'Abwesenheiten', href: resolve('/(app)/events/[[view=eventview]]', { view: 'absences' }) }
	];
	let showPast = $state(false);
	let limit = $state(10);
	let editing = $state<TeamEvent | null>(null);
	let creating = $state(false);
	let selected = $state<TeamEvent | null>(null);

	// Answers and (where allowed) reasons.
	let attendance = $state<Attendance[]>([]);
	let reasons = $state<AttendanceReason[]>([]);
	let guests = $state<EventGuest[]>([]);
	// Only answers of the last weeks and the coming events – the whole history (thousands of answers
	// after a season) only when past events or the calendar are open.
	const RECENT = 42 * 24 * 3600 * 1000;
	const wholeHistory = $derived(showPast || view === 'calendar');
	async function loadAnswers() {
		const since = wholeHistory ? '' : new Date(Date.now() - RECENT).toISOString().replace('T', ' ');
		const filter = since
			? pb.filter('team = {:t} && event.start >= {:since}', { t: data.team.id, since })
			: pb.filter('team = {:t}', { t: data.team.id });
		try {
			[attendance, reasons, guests] = await Promise.all([
				// only what the cards need – a third of the data
				pb.collection('attendance').getFullList<Attendance>({ filter, batch: 1000, fields: 'id,event,member,status' }),
				pb.collection('attendance_reasons').getFullList<AttendanceReason>({ filter, batch: 1000 }),
				pb.collection('event_guests').getFullList<EventGuest>({ filter, sort: 'created', batch: 1000 })
			]);
		} catch (e) {
			showToast(errorMessage(e));
		}
	}
	$effect(() => {
		void data.team.id;
		void wholeHistory;
		loadAnswers();
	});

	// Live countdown.
	let now = $state(Date.now());
	$effect(() => {
		const t = setInterval(() => (now = Date.now()), 30000);
		return () => clearInterval(t);
	});

	const sorted = $derived([...data.events].sort((a, b) => toDate(a.start).getTime() - toDate(b.start).getTime()));
	const upcoming = $derived(sorted.filter((e) => toDate(e.end || e.start).getTime() >= now - 3 * 3600 * 1000));
	const past = $derived(sorted.filter((e) => toDate(e.end || e.start).getTime() < now - 3 * 3600 * 1000).reverse());

	async function refresh() {
		await Promise.all([reload(), loadAnswers()]);
		if (selected) selected = admin.data?.events.find((e) => e.id === selected!.id) ?? null;
	}

	async function remove(ev: TeamEvent, scope: 'one' | 'following') {
		const ids = scope === 'following' ? followingIds(data.events, ev) : [ev.id];
		if (!confirm(ids.length > 1 ? `${ids.length} Termine löschen? Alle Antworten dazu werden mitgelöscht.` : `„${ev.title}“ löschen?`)) return;
		try {
			if (ids.length === 1) await pb.collection('events').delete(ev.id);
			else await pb.send('/api/lockerkeeper/events/bulk', { method: 'POST', body: { delete: ids, label: `Terminserie „${ev.title}“ gelöscht` } });
		} catch (e) {
			showToast(errorMessage(e));
		}
		if (selected?.id === ev.id) selected = null;
		refresh();
	}

	const calendarUrl = $derived(new URL(`/api/lockerkeeper/ical/${encodeURIComponent(data.team.public_key)}`, location.origin).toString());
	const cardProps = $derived({
		members: data.members,
		attendance,
		reasons,
		guests,
		tasks: data.tasks,
		me: auth.user?.member ?? '',
		isCoach: isCoach(),
		canManage: isCoach(),
		now,
		onChanged: loadAnswers,
		onTasksChanged: reload,
		onEdit: (e: TeamEvent) => ((editing = e), (creating = false), scrollTo({ top: 0, behavior: 'smooth' })),
		onDelete: remove
	});
</script>

<div class="row between" style="margin-bottom: .75rem">
	<div class="segmented" role="tablist" style="margin: 0">
		{#each views as v (v.id)}
			<a role="tab" href={v.href} aria-selected={view === v.id} class:active={view === v.id} data-sveltekit-noscroll>{v.label}</a>
		{/each}
	</div>
	{#if isCoach() && !creating && !editing && view !== 'absences'}
		<button class="primary" onclick={() => (creating = true)}>+ Termin</button>
	{/if}
</div>

{#if (creating || editing) && view !== 'absences'}
	{#key editing?.id ?? 'new'}
		<EventForm
			teamId={data.team.id}
			events={data.events}
			event={editing}
			defaultAnswerTraining={data.team.default_answer_training ?? ''}
			onDone={() => {
				creating = false;
				editing = null;
				refresh();
			}}
		/>
	{/key}
{/if}

{#if view === 'absences'}
	<Absences teamId={data.team.id} members={data.members} me={auth.user?.member ?? ''} isCoach={isCoach()} onChanged={loadAnswers} />
{:else if view === 'calendar'}
	<MonthCalendar events={data.events} selected={selected?.id} onSelect={(e) => (selected = e)} />
	{#if selected}
		<div style="margin-top: .75rem">
			<EventCard event={selected} {...cardProps} />
		</div>
	{:else}
		<p class="muted small">Tippe auf einen Termin, um zu antworten.</p>
	{/if}
{:else}
	{#each upcoming.slice(0, limit) as e (e.id)}
		<EventCard event={e} {...cardProps} />
	{:else}
		<p class="muted">Keine kommenden Termine.</p>
	{/each}
	{#if upcoming.length > limit}
		<button onclick={() => (limit += 10)}>Weitere Termine anzeigen ({upcoming.length - limit})</button>
	{/if}

	{#if past.length}
		<label class="check small" style="margin-top: 1rem"><input type="checkbox" bind:checked={showPast} /> vergangene Termine anzeigen</label>
		{#if showPast}
			<div style="margin-top: .75rem">
				{#each past.slice(0, 20) as e (e.id)}<EventCard event={e} {...cardProps} />{/each}
			</div>
		{/if}
	{/if}
{/if}

{#if view !== 'absences'}
	<div class="card stack small" style="margin-top: 1.25rem">
		<h3>Termine im eigenen Kalender</h3>
		<p class="muted" style="margin: 0">Neue und geänderte Termine erscheinen automatisch im Kalender.</p>
		<div class="row">
			<a class="button small primary" href={calendarUrl.replace(/^https?:/, 'webcal:')}>Kalender abonnieren (iPhone, Mac, Outlook)</a>
			<button class="small" onclick={() => navigator.clipboard.writeText(calendarUrl).then(() => showToast('Kalender-Link kopiert', 'info'))}>
				Link kopieren (Google Kalender)
			</button>
		</div>
		<p class="muted" style="margin: 0">
			Google Kalender: am Computer unter „Weitere Kalender → Per URL“ den kopierten Link einfügen.
		</p>
	</div>
{/if}
