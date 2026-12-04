<script lang="ts">
	// One event: times, tasks (Thekendienst …), deadline countdown, answers (yes / maybe / no) and who is coming.
	import { ClipboardList, MapPin, Timer, Users, X } from '@lucide/svelte';
	import { pb, errorMessage } from '../pb';
	import { kindLabel } from '../format';
	import { showToast } from '../toast.svelte';
	import { answerLimit, assignable, countdown, fromPb, localTime, mapsUrl, summarize, TASK_NAME_MAX, taskNames, tasksOf } from '../events';
	import type { Attendance, AttendanceReason, AttendanceStatus, EventTask, Member, TeamEvent } from '../types';

	let {
		event,
		members,
		attendance,
		reasons,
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
	const past = $derived(fromPb(event.start).getTime() < now);
	const locked = $derived(!left && !isCoach);
	const start = $derived(fromPb(event.start));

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

	// ---- Tasks ----
	const myTasks = $derived(tasksOf(event.id, tasks));
	const taken = $derived(myTasks.filter((t) => t.member).length);
	const suggestions = $derived(taskNames(tasks));
	const people = $derived(assignable(members));
	let addingTask = $state(false);
	let taskName = $state('');
	let taskCount = $state(1);

	async function taskAction(fn: () => Promise<unknown>) {
		busy = true;
		try {
			await fn();
		} catch (err) {
			showToast(errorMessage(err));
		} finally {
			busy = false;
			onTasksChanged?.();
		}
	}

	function addTask(e: SubmitEvent) {
		e.preventDefault();
		const name = taskName.trim().replace(/\s+/g, ' ');
		if (!name) return showToast('Bitte gib einen Namen für die Aufgabe ein, z. B. Thekendienst.');
		const sort = Math.max(0, ...myTasks.map((t) => t.sort || 0)) + 1;
		taskAction(async () => {
			for (let i = 0; i < taskCount; i++) {
				await pb.collection('event_tasks').create({ team: event.team, event: event.id, name, member: '', sort: sort + i });
			}
			taskName = '';
			taskCount = 1;
			addingTask = false;
		});
	}

	const setTaskMember = (t: EventTask, member: string) => taskAction(() => pb.collection('event_tasks').update(t.id, { member }));

	function removeTask(t: EventTask) {
		const who = nameOf(t.member);
		if (!confirm(`Aufgabe „${t.name}“${who ? ` (${who})` : ''} entfernen?`)) return;
		taskAction(() => pb.collection('event_tasks').delete(t.id));
	}

	const weekday = $derived(start.toLocaleDateString('de-DE', { weekday: 'short' }));
	const dayMonth = $derived(start.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }));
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

	{#if myTasks.length || canManage}
		<section class="tasks" aria-label="Aufgaben">
			<div class="tasks-head">
				<strong><ClipboardList size={15} class="icon" /> Aufgaben</strong>
				{#if myTasks.length}<span class="muted small">{taken}/{myTasks.length} vergeben</span>{/if}
				{#if canManage && !addingTask}
					<button class="small add-task" onclick={() => (addingTask = true)}>+ Aufgabe</button>
				{/if}
			</div>
			{#each myTasks as t (t.id)}
				<div class="task" class:open={!t.member} class:mine={!!me && t.member === me}>
					<span class="task-name">{t.name}</span>
					{#if canManage}
						<span class="task-actions">
							<select
								class="small"
								value={t.member}
								disabled={busy}
								aria-label={`${t.name}: wer übernimmt?`}
								onchange={(ev) => setTaskMember(t, ev.currentTarget.value)}
							>
								<option value="">– noch offen –</option>
								{#each people as m (m.id)}<option value={m.id}>{m.name}</option>{/each}
								{#if t.member && !people.some((m) => m.id === t.member)}<option value={t.member}>{nameOf(t.member)}</option>{/if}
							</select>
							<button class="small icon-only" title={`Aufgabe „${t.name}“ entfernen`} aria-label={`Aufgabe „${t.name}“ entfernen`} disabled={busy} onclick={() => removeTask(t)}>
								<X size={15} />
							</button>
						</span>
					{:else}
						<span class="task-actions">
							{#if t.member}
								<span class="who">{nameOf(t.member)}</span>
								{#if t.member === me && !past}
									<button class="small" disabled={busy} onclick={() => setTaskMember(t, '')}>Abgeben</button>
								{/if}
							{:else}
								<span class="muted">offen</span>
								{#if me && !past}
									<button class="small primary" disabled={busy} onclick={() => setTaskMember(t, me)}>Übernehmen</button>
								{/if}
							{/if}
						</span>
					{/if}
				</div>
			{:else}
				{#if !addingTask}<p class="muted small none">Noch keine Aufgaben – z. B. Thekendienst, Kasse, Fahrdienst.</p>{/if}
			{/each}
			{#if canManage && addingTask}
				<form class="task-form" onsubmit={addTask}>
					<input
						class="input"
						bind:value={taskName}
						maxlength={TASK_NAME_MAX}
						list={`task-names-${event.id}`}
						placeholder="z. B. Thekendienst"
						aria-label="Name der Aufgabe"
					/>
					<datalist id={`task-names-${event.id}`}>
						{#each suggestions as n (n)}<option value={n}></option>{/each}
					</datalist>
					<select bind:value={taskCount} aria-label="Wie oft?" title="Wie viele Personen?">
						{#each [1, 2, 3, 4, 5] as n (n)}<option value={n}>{n}×</option>{/each}
					</select>
					<button class="primary small" type="submit" disabled={busy}>Hinzufügen</button>
					<button class="small" type="button" onclick={() => ((addingTask = false), (taskName = ''))}>Abbrechen</button>
				</form>
			{/if}
		</section>
	{/if}

	{#if event.default_answer === 'yes' && !past}
		<p class="default-answer small yes">👍 Alle sind standardmäßig zugesagt – wer nicht kann, sagt bitte ab.</p>
	{:else if event.default_answer === 'no' && !past}
		<p class="default-answer small no">👎 Alle sind standardmäßig abgesagt – wer kommt, sagt bitte zu.</p>
	{/if}

	{#if !past}
		<p class="deadline small" class:over={!left}>
			<Timer size={15} class="timer" />
			{#if left}
				{left} zum Antworten{#if event.deadline}{' '}<span class="muted">(bis {fromPb(event.deadline).toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} Uhr)</span>{/if}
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
				title={mine === s ? `Deine Antwort: ${LABEL[s]}` : LABEL[s]}
				aria-pressed={mine === s}
			>
				{ICON[s]} <strong>{summary[s].length}</strong>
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
				{#if list.length}
					<tbody class="group-{key}">
						<tr class="group-head">
							<th colspan="2">{icon} {title} <span class="count">({list.length})</span></th>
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
					</tbody>
				{/if}
			{/each}
		</table>
	{/if}
</article>

<style>
	.event {
		padding: 0;
		overflow: hidden;
		border-left: 5px solid var(--line);
	}
	.event.kind-training {
		border-left-color: var(--accent);
	}
	.event.kind-game {
		border-left-color: var(--ok);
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
	.tasks {
		padding: 0.5rem 1rem 0.6rem;
		border-bottom: 1px solid var(--line);
	}
	.tasks-head {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-height: 2rem;
	}
	.tasks-head :global(.icon) {
		vertical-align: -0.15em;
		color: var(--accent);
	}
	.add-task {
		margin-left: auto;
	}
	.task {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding: 0.4rem 0;
		border-top: 1px solid var(--line);
	}
	.task-name {
		font-weight: 600;
	}
	.task-actions {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		min-width: 0;
	}
	.task-actions select {
		max-width: 12rem;
	}
	.task.mine .who {
		font-weight: 700;
		background: var(--me);
		border-radius: 4px;
	}
	.icon-only {
		padding: 0.25rem;
		line-height: 0;
	}
	.none {
		margin: 0.1rem 0 0;
	}
	.task-form {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		padding-top: 0.5rem;
		border-top: 1px solid var(--line);
	}
	.task-form .input {
		flex: 1 1 10rem;
		min-width: 0;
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
