<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { teamCodeOf } from '#lib/validation.ts';

	const LAST_KEY = 'lockerkeeper:last-team';
	let code = $state('');
	const last = typeof localStorage !== 'undefined' ? localStorage.getItem(LAST_KEY) : null;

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
