<script lang="ts">
	// One event on the public team link: read-only, compact.
	import { MapPin } from '@lucide/svelte';
	import { formatDateTime, kindLabel } from '../../format';
	import { localTime, mapsUrl, tasksOf } from '../../events';
	import type { EventTask, TeamEvent } from '../../types';

	let {
		event: e,
		tasks,
		me,
		memberName
	}: { event: TeamEvent; tasks: EventTask[]; me: string; memberName: (id: string) => string } = $props();

	const myTasks = $derived(tasksOf(e.id, tasks));
</script>

<div class="card event kind-{e.kind}">
	<h3>{e.title}</h3>
	<div class="muted small">
		{[formatDateTime(e.start), kindLabel[e.kind]].filter(Boolean).join(' · ')}
	</div>
	<div class="small">
		{#if e.meet}Treffen <strong>{localTime(e.meet)}</strong>{' · '}{/if}Beginn <strong>{localTime(e.start)}</strong>{#if e.end}{' · '}Ende <strong>{localTime(e.end)}</strong>{/if}
	</div>
	{#if e.location}<div class="small pin-line"><MapPin size={14} /> <a href={mapsUrl(e)} target="_blank" rel="noopener">{e.location}</a></div>{/if}
	{#if e.notes}<div class="muted small" style="white-space: pre-line">{e.notes}</div>{/if}
	{#if myTasks.length}
		<ul class="tasks small">
			{#each myTasks as t (t.id)}
				<li><strong>{t.name}</strong>: {#if t.member}<span class:me={t.member === me}>{memberName(t.member)}</span>{:else}<span class="muted">noch offen</span>{/if}</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.event {
		border-left: 5px solid var(--line);
	}
	.event.kind-game {
		border-left-color: var(--game);
	}
	.event.kind-training {
		border-left-color: var(--training);
	}
	.tasks {
		list-style: none;
		margin: 0.4rem 0 0;
		padding: 0.4rem 0 0;
		border-top: 1px solid var(--line);
	}
	.tasks .me {
		font-weight: 700;
		background: var(--me);
		border-radius: 4px;
	}
	.pin-line {
		display: flex;
		align-items: center;
		gap: 0.3rem;
	}
</style>
