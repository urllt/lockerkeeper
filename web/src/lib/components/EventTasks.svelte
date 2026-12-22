<script lang="ts">
	// Tasks of one event (Thekendienst …): the Trainer adds, assigns and removes them,
	// players take an open task themselves or give their own back until the event starts.
	import { ClipboardList, X } from '@lucide/svelte';
	import { pb, errorMessage } from '../pb';
	import { showToast } from '../toast.svelte';
	import { assignable, TASK_NAME_MAX, taskNames, tasksOf } from '../events';
	import type { EventTask, Member, TeamEvent } from '../types';

	let {
		event,
		tasks,
		members,
		me,
		canManage,
		past,
		onChanged
	}: {
		event: TeamEvent;
		/** All tasks of the team (the ones of this event are picked here). */
		tasks: EventTask[];
		members: Member[];
		me: string;
		canManage: boolean;
		past: boolean;
		onChanged: () => void;
	} = $props();

	let busy = $state(false);
	const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? '';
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
			onChanged();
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
</script>

{#if myTasks.length || canManage}
	<div class="tasks" role="group" aria-label="Aufgaben">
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
		{/each}
		{#if canManage && addingTask}
			<form class="task-form" onsubmit={addTask}>
				<input
					class="input"
					bind:value={taskName}
					placeholder="z. B. Thekendienst, Kasse, Fahrdienst"
					maxlength={TASK_NAME_MAX}
					list={`task-names-${event.id}`}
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
	</div>
{/if}

<style>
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
</style>
