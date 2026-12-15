<script lang="ts">
	// One event: times, tasks (Thekendienst …), deadline countdown, answers (yes / maybe / no), who is
	// coming – and guest players the Trainer adds (e.g. from the youth team).
	import { MapPin, Timer, Users } from '@lucide/svelte';
	import { pb, errorMessage } from '../pb';
	import { formatDayMonth, kindLabel, toDate } from '../format';
	import { showToast } from '../toast.svelte';
	import { answerLimit, countdown, localTime, mapsUrl, summarize } from '../events';
	import EventTasks from './EventTasks.svelte';
	import type { Attendance, AttendanceReason, AttendanceStatus, EventGuest, EventTask, Member, TeamEvent } from '../types';

	let {
		event,
		members,
		attendance,
		reasons,
		guests = [],
		tasks = [],
		me,
		isCoach,
		canManage,
		now,
		onChanged,
		onTasksChanged,
		onEdit,
		onDelete
	}: {
		event: TeamEvent;
		members: Member[];
		attendance: Attendance[];
		reasons: AttendanceReason[];
		/** All guest players of the team (the ones of this event are picked here). */
		guests?: EventGuest[];
		/** All tasks of the team (the ones of this event are picked here). */
		tasks?: EventTask[];
		me: string;
		isCoach: boolean;
		canManage: boolean;
		now: number;
		onChanged: () => void;
		onTasksChanged?: () => void;
		onEdit?: (e: TeamEvent) => void;
		onDelete?: (e: TeamEvent, scope: 'one' | 'following') => void;
	} = $props();

	const LABEL: Record<AttendanceStatus, string> = { yes: 'Zusage', maybe: 'Unsicher', no: 'Absage' };
	const ICON: Record<AttendanceStatus, string> = { yes: '👍', maybe: '❓', no: '👎' };

	const summary = $derived(summarize(event.id, members, attendance, event.default_answer));
	const isAuto = (id: string) => summary.auto.some((m) => m.id === id);
	const mine = $derived(attendance.find((a) => a.event === event.id && a.member === me)?.status ?? (isAuto(me) && event.default_answer ? event.default_answer : undefined));
	const reasonOf = (memberId: string) => reasons.find((r) => r.event === event.id && r.member === memberId)?.reason ?? '';
	const limit = $derived(answerLimit(event));
	const left = $derived(countdown(limit, now));
	const past = $derived(toDate(event.start).getTime() < now);
	const locked = $derived(!left && !isCoach);
	const start = $derived(toDate(event.start));
	const guestsHere = $derived(guests.filter((g) => g.event === event.id));
	const guestCount = (n: number) => (n === 1 ? '1 Gast' : `${n} Gäste`);

	let showList = $state(false);
	let confirmDelete = $state(false);
	// Inline answer form
	let answering = $state<AttendanceStatus | null>(null);
	let target = $state('');
	let reason = $state('');
	let busy = $state(false);

	/** A reason is required for ❓ / 👎 – except when the coach answers for somebody else. */
	const reasonRequired = $derived(answering !== null && answering !== 'yes' && !(isCoach && target !== me));

	function open(status: AttendanceStatus, forMember = me) {
		if (!forMember) return showToast('Dein Login ist noch mit keinem Namen in der Mitgliederliste verknüpft – frag deinen Trainer.');
		if (locked && forMember === me) return showToast('Die Antwortfrist ist abgelaufen – jetzt kann nur noch der Trainer etwas ändern.');
		answering = status;
		target = forMember;
		reason = reasonOf(forMember);
	}

	async function save(e: SubmitEvent) {
		e.preventDefault();
		if (!answering) return;
		if (reasonRequired && !reason.trim()) return showToast('Bitte gib einen Grund an.');
		busy = true;
		try {
			await pb.send('/api/lockerkeeper/attendance', {
				method: 'POST',
				body: { event: event.id, member: target, status: answering, reason: reason.trim() }
			});
			answering = null;
			onChanged();
		} catch (err) {
			showToast(errorMessage(err));
		} finally {
			busy = false;
		}
	}

	// ---- Guest players (Trainer only) ----
	let guestName = $state('');
	async function addGuest(e: SubmitEvent) {
		e.preventDefault();
		const name = guestName.trim();
		if (!name) return;
		busy = true;
		try {
			await pb.collection('event_guests').create({ team: event.team, event: event.id, name });
			guestName = '';
			onChanged();
		} catch (err) {
			showToast(errorMessage(err));
		} finally {
			busy = false;
		}
	}
	async function removeGuest(g: EventGuest) {
		if (!confirm(`${g.name} als Gast entfernen?`)) return;
		try {
			await pb.collection('event_guests').delete(g.id);
			onChanged();
		} catch (err) {
			showToast(errorMessage(err));
		}
	}

	const weekday = $derived(start.toLocaleDateString('de-DE', { weekday: 'short' }));
	const dayMonth = $derived(formatDayMonth(event.start));
	const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? '';
	/** Notes with clickable links (e.g. the game on handball.net). */
	function linkParts(text: string) {
		return text.split(/(https?:\/\/[^\s]+)/).filter(Boolean).map((t) => ({ text: t.startsWith('http') ? t.replace(/^https?:\/\/(www\.)?/, '') : t, url: t.startsWith('http') ? t : '' }));
	}
</script>

<article class="event card kind-{event.kind}" class:past>
	<header class="head">
		<div class="date">
			<span class="wd">{weekday}</span>
			<strong class="dm">{dayMonth}</strong>
		</div>
		<div class="grow">
			<h3>{event.title}</h3>
			<div class="muted small">
				{[kindLabel[event.kind], event.series ? 'Serie' : ''].filter(Boolean).join(' · ')}
			</div>
		</div>
		{#if canManage}
			<div class="row" style="gap: .3rem">
				<button class="small" onclick={() => onEdit?.(event)}>Bearbeiten</button>
				<button class="small danger" onclick={() => (event.series ? (confirmDelete = !confirmDelete) : onDelete?.(event, 'one'))}>Löschen</button>
			</div>
		{/if}
	</header>

	{#if confirmDelete}
		<div class="row small notice">
			<span>Termin einer Serie löschen:</span>
			<button class="small danger" onclick={() => onDelete?.(event, 'one')}>nur diesen</button>
			<button class="small danger" onclick={() => onDelete?.(event, 'following')}>diesen und alle folgenden</button>
			<button class="small" onclick={() => (confirmDelete = false)}>Abbrechen</button>
		</div>
	{/if}

	<div class="times">
		<div><span class="muted small">Treffen</span> <strong>{event.meet ? localTime(event.meet) : '–'}</strong></div>
		<div><span class="muted small">Beginn</span> <strong>{localTime(event.start)}</strong></div>
		<div><span class="muted small">Ende</span> <strong>{event.end ? localTime(event.end) : '–'}</strong></div>
	</div>

	{#if event.location}
		<p class="address small">
			<MapPin size={15} class="pin" /> <a href={mapsUrl(event)} target="_blank" rel="noopener">{event.location}</a>
		</p>
	{/if}

	{#if event.import_gone && !past}
		<p class="gone small">Dieses Spiel steht nicht mehr im Spielplan von handball.net – abgesetzt oder verlegt?</p>
	{/if}

	{#if event.notes}
		<p class="notes small">
			{#each linkParts(event.notes) as part, i (i)}{#if part.url}<a href={part.url} target="_blank" rel="noopener">{part.text}</a>{:else}{part.text}{/if}{/each}
		</p>
	{/if}

	<EventTasks {event} {tasks} {members} {me} {canManage} {past} onChanged={() => onTasksChanged?.()} />

	{#if event.default_answer === 'yes' && !past}
		<p class="default-answer small yes">👍 Alle sind standardmäßig zugesagt – wer nicht kann, sagt bitte ab.</p>
	{:else if event.default_answer === 'no' && !past}
		<p class="default-answer small no">👎 Alle sind standardmäßig abgesagt – wer kommt, sagt bitte zu.</p>
	{/if}

	{#if !past}
		<p class="deadline small" class:over={!left}>
			<Timer size={15} class="timer" />
			{#if left}
				{left} zum Antworten{#if event.deadline}{' '}<span class="muted">(bis {toDate(event.deadline).toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} Uhr)</span>{/if}
			{:else}
				Antwortfrist abgelaufen{isCoach ? ' – als Trainer kannst du noch ändern' : ' – Änderungen nur noch durch den Trainer'}
			{/if}
		</p>
	{/if}

	<div class="votes" role="group" aria-label="Antwort">
		{#each ['yes', 'maybe', 'no'] as const as s (s)}
			<button
				class="vote vote-{s}"
				class:active={mine === s}
				class:dim={locked}
				onclick={() => open(s)}
				title={(mine === s ? `Deine Antwort: ${LABEL[s]}` : LABEL[s]) + (s === 'yes' && guestsHere.length ? ` (dazu ${guestCount(guestsHere.length)})` : '')}
				aria-pressed={mine === s}
			>
				{ICON[s]} <strong>{summary[s].length}</strong>{#if s === 'yes' && guestsHere.length}<span class="plus">+{guestsHere.length}</span>{/if}
			</button>
		{/each}
		<button class="vote" class:active-list={showList} onclick={() => (showList = !showList)} title="Wer kommt?" aria-expanded={showList}>
			<Users size={17} /> <span class="small">{summary.open.length ? `${summary.open.length} offen` : 'alle'}</span>
		</button>
	</div>

	{#if answering}
		<form class="answer stack" onsubmit={save}>
			<div class="small">
				<strong>{ICON[answering]} {LABEL[answering]}</strong>{#if target !== me} für <strong>{nameOf(target)}</strong>{/if}
			</div>
			<textarea
				class="input"
				rows="2"
				maxlength="500"
				bind:value={reason}
				required={reasonRequired}
				placeholder={reasonRequired ? 'Grund (Pflicht) – z. B. krank, Arbeit, Urlaub' : answering === 'yes' ? 'Bemerkung (optional)' : 'Grund (optional)'}
			></textarea>
			<p class="muted small" style="margin: 0">Den Grund sehen nur Trainer und Betreuer.</p>
			<div class="row">
				<button class="primary small" type="submit" disabled={busy}>Speichern</button>
				<button class="small" type="button" onclick={() => (answering = null)}>Abbrechen</button>
			</div>
		</form>
	{/if}

	{#if showList}
		<table class="people">
			{#each [['yes', 'Zugesagt', '👍'], ['maybe', 'Unsicher', '❓'], ['no', 'Abgesagt', '👎'], ['open', 'Noch keine Antwort', '…']] as const as [key, title, icon] (key)}
				{@const list = summary[key]}
				{@const extra = key === 'yes' ? guestsHere : []}
				{#if list.length || extra.length}
					<tbody class="group-{key}">
						<tr class="group-head">
							<th colspan="2">{icon} {title} <span class="count">({list.length}{extra.length ? ` + ${guestCount(extra.length)}` : ''})</span></th>
						</tr>
						{#each list as m (m.id)}
							<tr class:me={m.id === me}>
								<td>
									<span class="name">{m.name}</span>
									{#if (key === 'yes' || key === 'no') && isAuto(m.id)}<span class="muted small"> · automatisch</span>{/if}
									{#if reasonOf(m.id)}<div class="reason muted small">„{reasonOf(m.id)}“</div>{/if}
								</td>
								<td class="set">
									{#if isCoach}
										{#each ['yes', 'maybe', 'no'] as const as s (s)}
											<button class="mini" class:on={key === s} title={`${LABEL[s]} für ${m.name} eintragen`} onclick={() => open(s, m.id)}>{ICON[s]}</button>
										{/each}
									{/if}
								</td>
							</tr>
						{/each}
						{#each extra as g (g.id)}
							<tr class="guest">
								<td>
									<span class="name">{g.name}</span> <span class="badge">Gast</span>
									{#if g.note}<div class="reason muted small">{g.note}</div>{/if}
								</td>
								<td class="set">
									{#if isCoach}<button class="mini" title={`${g.name} als Gast entfernen`} onclick={() => removeGuest(g)}>✕</button>{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				{/if}
			{/each}
		</table>
		{#if isCoach}
			<form class="add-guest" onsubmit={addGuest}>
				<input bind:value={guestName} maxlength="60" placeholder="Gastspieler, z. B. Jonas (A-Jugend)" aria-label="Name des Gastspielers" />
				<button class="small" type="submit" disabled={busy || !guestName.trim()}>+ Gast</button>
			</form>
		{/if}
	{/if}
</article>

<style>
	.plus {
		font-size: 0.75rem;
		font-weight: 600;
		color: var(--muted);
		margin-left: 0.1rem;
	}
	.add-guest {
		display: flex;
		gap: 0.5rem;
		padding: 0.6rem 1rem 0.8rem;
		border-top: 1px solid var(--line);
	}
	.add-guest input {
		flex: 1;
		min-width: 0;
	}
	.event {
		padding: 0;
		overflow: hidden;
		border-left: 5px solid var(--line);
	}
	.event.kind-training {
		border-left-color: var(--training);
	}
	.event.kind-game {
		border-left-color: var(--game);
	}
	.event.past {
		opacity: 0.7;
	}
	.head {
		display: flex;
		align-items: center;
		gap: 0.9rem;
		padding: 0.8rem 1rem;
		border-bottom: 1px solid var(--line);
	}
	.date {
		display: flex;
		flex-direction: column;
		align-items: center;
		min-width: 3rem;
		padding-right: 0.9rem;
		border-right: 1px solid var(--line);
		line-height: 1.2;
	}
	.date .wd {
		font-size: 0.72rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--accent);
	}
	.date .dm {
		font-family: var(--font-head);
		font-size: 1.35rem;
		font-weight: 700;
		line-height: 1.05;
	}
	.head h3 {
		margin: 0;
	}
	.times {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		text-align: center;
		padding: 0.6rem 0.5rem;
		border-bottom: 1px solid var(--line);
	}
	.times > div + div {
		border-left: 1px solid var(--line);
	}
	.times strong {
		margin-left: 0.3rem;
	}
	.notes {
		margin: 0;
		padding: 0.5rem 1rem;
		white-space: pre-line;
		border-bottom: 1px solid var(--line);
	}
	.deadline {
		margin: 0;
		padding: 0.5rem 1rem;
		color: var(--accent);
		border-bottom: 1px solid var(--line);
	}
	.deadline :global(.timer) {
		vertical-align: -0.15em;
	}
	.deadline.over {
		color: var(--danger);
	}
	.votes {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
	}
	.vote {
		border: none;
		border-radius: 0;
		justify-content: center;
		padding: 0.7rem 0.4rem;
		background: transparent;
		gap: 0.4rem;
		font-size: 1rem;
	}
	.vote + .vote {
		border-left: 1px solid var(--line);
	}
	.vote.dim {
		opacity: 0.55;
	}
	.vote-yes.active {
		background: var(--ok-soft);
		color: var(--ok);
	}
	.vote-maybe.active {
		background: color-mix(in srgb, #f5b82e 25%, transparent);
	}
	.vote-no.active {
		background: color-mix(in srgb, var(--danger) 22%, transparent);
		color: var(--danger);
	}
	.vote.active-list {
		background: var(--accent-soft);
	}
	.answer {
		padding: 0.8rem 1rem;
		border-top: 1px solid var(--line);
		background: var(--bg);
	}
	/* Answers: one table, each group starts with a coloured header row. */
	.people {
		width: 100%;
		border-collapse: collapse;
		border-top: 1px solid var(--line);
		font-size: 0.95rem;
	}
	.people td {
		padding: 0.45rem 1rem;
		border-bottom: 1px solid var(--line);
		text-align: left;
		vertical-align: top;
	}
	.group-head th {
		text-align: left;
		padding: 0.4rem 1rem;
		font-size: 0.8rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		border-bottom: 1px solid var(--line);
	}
	.group-head .count {
		font-weight: 400;
	}
	.group-yes .group-head th {
		background: var(--ok-soft);
		color: var(--ok);
		border-left: 4px solid var(--ok);
	}
	.group-maybe .group-head th {
		background: color-mix(in srgb, #f5b82e 22%, transparent);
		color: #b7860b;
		border-left: 4px solid #f5b82e;
	}
	.group-no .group-head th {
		background: color-mix(in srgb, var(--danger) 16%, transparent);
		color: var(--danger);
		border-left: 4px solid var(--danger);
	}
	.group-open .group-head th {
		background: var(--bg);
		color: var(--muted);
		border-left: 4px solid var(--line);
	}
	.people tr.me .name {
		font-weight: 700;
		background: var(--me);
		border-radius: 4px;
	}
	.set {
		width: 1%;
		white-space: nowrap;
		text-align: right !important;
	}
	.mini {
		padding: 0 0.25rem;
		font-size: 0.8rem;
		opacity: 0.45;
		border-color: transparent;
	}
	@media (pointer: coarse) {
		.mini {
			min-width: 2.25rem;
			min-height: 2.25rem;
			justify-content: center;
		}
	}
	.mini.on,
	.mini:hover {
		opacity: 1;
	}
	.gone {
		margin: 0;
		padding: 0.5rem 1rem;
		border-bottom: 1px solid var(--line);
		color: var(--danger);
	}
	.default-answer {
		margin: 0;
		padding: 0.5rem 1rem;
		border-bottom: 1px solid var(--line);
	}
	.default-answer.yes {
		color: var(--ok);
	}
	.default-answer.no {
		color: var(--danger);
	}
	.address {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		margin: 0;
		padding: 0.5rem 1rem;
		border-bottom: 1px solid var(--line);
	}
	.reason {
		font-style: italic;
		white-space: pre-line;
	}
	@media (max-width: 600px) {
		.times {
			font-size: 0.85rem;
		}
		.times strong {
			display: block;
			margin: 0;
		}
	}
</style>
