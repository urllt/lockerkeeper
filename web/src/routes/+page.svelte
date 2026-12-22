<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { auth } from '#lib/auth.svelte.ts';
	import { lastTeam } from '#lib/storage.ts';
	import { teamCodeOf } from '#lib/validation.ts';

	let code = $state('');
	const last = lastTeam();

	// Logged in: straight to the own team's events. Opened from the home screen (manifest
	// start_url "/?app") without login: the team link used last (it starts with Termine, too).
	onMount(() => {
		if (auth.user) goto(resolve('/(app)/events/[[view=eventview]]', {}), { replaceState: true });
		else if (last && page.url.searchParams.has('app')) goto(teamLink(last), { replaceState: true });
	});

	const teamLink = (key: string) => resolve('/team/[key]/[...view]', { key, view: 'events' });

	function open(e: SubmitEvent) {
		e.preventDefault();
		// A pasted link (new /team/<code>/… or old /t/<code>) or the code itself; "Waldsee-H1" works like "waldsee-h1".
		const text = code.trim();
		const fromLink = text.match(/\/(?:team|t)\/([^/?#]+)/)?.[1];
		const key = teamCodeOf(fromLink ?? text.replace(/\/+$/, '').split('/').pop() ?? '');
		if (key) goto(teamLink(key));
	}
</script>

<h1>Kabinenwart</h1>

{#if last}
	<div class="card">
		<a class="button primary" href={teamLink(last)}>Zu meinem Team →</a>
	</div>
{/if}

<form class="card stack" onsubmit={open}>
	<h2 class="card-title">Team öffnen</h2>
	<p class="muted small">Den Link bekommst du vom Trainer.</p>
	<div class="row">
		<input class="grow" placeholder="Team-Code oder Link" bind:value={code} aria-label="Team-Code" />
		<button class="primary" type="submit">Öffnen</button>
	</div>
</form>

<style>
	/* Level 2 for screen readers, looks like the other card titles (h3). */
	.card-title {
		font-size: 1.2rem;
		font-weight: 600;
		text-transform: none;
		letter-spacing: 0.01em;
		color: var(--text);
		margin: 0 0 0.5rem;
	}
</style>
