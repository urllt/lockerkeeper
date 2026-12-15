<script lang="ts">
	// Unknown address (e.g. a mistyped or outdated link): explain and offer the way back.
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { auth } from '#lib/auth.svelte.ts';
</script>

<svelte:head><title>Seite nicht gefunden – Kabinenwart</title></svelte:head>

{#if page.status === 404}
	<h1>Seite nicht gefunden</h1>
	<p class="muted">Diese Adresse gibt es nicht (mehr). Vielleicht ist der Link veraltet oder unvollständig.</p>
{:else}
	<h1>Etwas ist schiefgelaufen</h1>
	<p class="muted">{page.error?.message ?? 'Unbekannter Fehler'}</p>
{/if}
<a class="button primary" href={auth.user ? resolve('/(app)/events/[[view=eventview]]', {}) : resolve('/')}>
	{auth.user ? 'Zu den Terminen' : 'Zur Startseite'}
</a>
