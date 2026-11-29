<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';

	const LAST_KEY = 'team-duty:last-team';
	let code = $state('');
	const last = typeof localStorage !== 'undefined' ? localStorage.getItem(LAST_KEY) : null;

	function open(e: SubmitEvent) {
		e.preventDefault();
		const key = code.trim().split('/').pop();
		if (key) goto(resolve('/t/[key]', { key }));
	}
</script>

<h1>👕 Team-Dienste</h1>
<p class="muted">Wer wäscht als Nächstes die Trikots? Hier siehst du es.</p>

{#if last}
	<div class="card">
		<a class="button primary" href={resolve('/t/[key]', { key: last })}>Zu meinem Team →</a>
	</div>
{/if}

<form class="card stack" onsubmit={open}>
	<h3>Team öffnen</h3>
	<p class="muted small">Den Link bzw. Team-Code bekommst du von deinem Trainer (z.&nbsp;B. in der WhatsApp-Gruppe).</p>
	<div class="row">
		<input class="grow" placeholder="Team-Code oder Link" bind:value={code} aria-label="Team-Code" />
		<button class="primary" type="submit">Öffnen</button>
	</div>
</form>

<footer class="small">
	<a href={resolve('/admin')}>Login für Trainer &amp; Kassenwart</a>
</footer>
