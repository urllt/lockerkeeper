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

	// Opened from the home screen (manifest start_url "/?app"): straight to the own team –
	// logged in to the app, otherwise to the team link used last.
	onMount(() => {
		if (!page.url.searchParams.has('app')) return;
		if (auth.user) goto(resolve('/admin'), { replaceState: true });
		else if (last) goto(resolve('/t/[key]', { key: last }), { replaceState: true });
	});

	function open(e: SubmitEvent) {
		e.preventDefault();
		// A pasted link or the code itself; "Waldsee-H1" works like "waldsee-h1".
		const key = teamCodeOf(code.trim().replace(/\/+$/, '').split('/').pop() ?? '');
		if (key) goto(resolve('/t/[key]', { key }));
	}
</script>

<h1>Kabinenwart</h1>

{#if last}
	<div class="card">
		<a class="button primary" href={resolve('/t/[key]', { key: last })}>Zu meinem Team →</a>
	</div>
{/if}

<form class="card stack" onsubmit={open}>
	<h3>Team öffnen</h3>
	<p class="muted small">Den Link bekommst du vom Trainer.</p>
	<div class="row">
		<input class="grow" placeholder="Team-Code oder Link" bind:value={code} aria-label="Team-Code" />
		<button class="primary" type="submit">Öffnen</button>
	</div>
</form>
