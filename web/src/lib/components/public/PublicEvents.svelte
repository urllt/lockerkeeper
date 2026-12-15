<script lang="ts">
	// Termine on the public team link: list or month calendar (like in the login area).
	import { toDate } from '../../format';
	import MonthCalendar from '../MonthCalendar.svelte';
	import PublicEventCard from './PublicEventCard.svelte';
	import type { TeamData } from '../../team-data';
	import type { TeamEvent } from '../../types';

	let {
		data,
		me,
		teamKey,
		sub,
		view,
		memberName
	}: {
		data: TeamData;
		me: string;
		teamKey: string;
		/** "" (list) or "calendar" */
		sub: string;
		/** Address of a view of the team link, e.g. view('events/calendar') */
		view: (v: string) => string;
		memberName: (id: string) => string;
	} = $props();

	const now = Date.now();
	const upcoming = $derived(data.events.filter((e) => toDate(e.start).getTime() > now - 3 * 3600 * 1000));
	const past = $derived(data.events.filter((e) => toDate(e.start).getTime() <= now - 3 * 3600 * 1000).reverse());
	let showPast = $state(false);
	let selected = $state<TeamEvent | null>(null);

	const calendarUrl = $derived(new URL(`/api/lockerkeeper/ical/${encodeURIComponent(teamKey)}`, location.origin).toString());
</script>

<div class="segmented" role="tablist">
	<a role="tab" href={view('events')} aria-selected={sub !== 'calendar'} class:active={sub !== 'calendar'} data-sveltekit-noscroll>Liste</a>
	<a role="tab" href={view('events/calendar')} aria-selected={sub === 'calendar'} class:active={sub === 'calendar'} data-sveltekit-noscroll>Kalender</a>
</div>

{#if sub === 'calendar'}
	<MonthCalendar events={data.events} selected={selected?.id} onSelect={(e) => (selected = e)} />
	{#if selected}
		<div style="margin-top: .75rem">
			<PublicEventCard event={selected} tasks={data.tasks} {me} {memberName} />
		</div>
	{/if}
{:else}
	{#each upcoming as e (e.id)}
		<PublicEventCard event={e} tasks={data.tasks} {me} {memberName} />
	{:else}
		<p class="muted">Keine kommenden Termine.</p>
	{/each}
	{#if past.length}
		<label class="check small" style="margin-top: 1rem"><input type="checkbox" bind:checked={showPast} /> vergangene Termine anzeigen</label>
		{#if showPast}
			<div style="margin-top: .75rem">
				{#each past.slice(0, 20) as e (e.id)}<PublicEventCard event={e} tasks={data.tasks} {me} {memberName} />{/each}
			</div>
		{/if}
	{/if}
{/if}

<p class="muted small" style="margin-top: 1rem">
	Termine im Handy-Kalender: <a href={calendarUrl.replace(/^https?:/, 'webcal:')}>abonnieren</a> ·
	<a href={calendarUrl}>.ics herunterladen</a>
</p>
