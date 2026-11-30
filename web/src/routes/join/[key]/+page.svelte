<script lang="ts">
	// Registration via the team invite link. Creates a pending account; a coach approves it.
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { pb, errorMessage } from '#lib/pb.ts';

	const key = $derived(page.params.key ?? '');

	let team = $state('');
	let names = $state<{ id: string; name: string }[]>([]);
	let loadError = $state('');
	let loading = $state(true);

	let form = $state({ member: '', name: '', email: '', consent: false });
	let error = $state('');
	let done = $state(false);
	let busy = $state(false);

	$effect(() => {
		const k = key;
		loading = true;
		pb.send<{ team: string; members: { id: string; name: string }[] }>(`/api/team-duty/invite/${encodeURIComponent(k)}`, {})
			.then((res) => {
				team = res.team;
				names = res.members;
			})
			.catch((e) => (loadError = e?.status === 404 ? 'Dieser Einladungslink ist ungültig oder abgelaufen.' : errorMessage(e)))
			.finally(() => (loading = false));
	});

	function pick(id: string) {
		form.member = id;
		const n = names.find((x) => x.id === id);
		if (n) form.name = n.name;
	}

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		error = '';
		try {
			await pb.send('/api/team-duty/register', {
				method: 'POST',
				body: { invite: key, member: form.member, name: form.name.trim(), email: form.email.trim(), consent: form.consent }
			});
			done = true;
		} catch (err) {
			const status = (err as { status?: number }).status;
			error = status === 429 ? 'Zu viele Anfragen. Bitte versuche es in einer Minute erneut.' : errorMessage(err);
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>Konto erstellen – {team || 'Team'}</title></svelte:head>

{#if loading}
	<p class="muted">Lade …</p>
{:else if loadError}
	<h1>Einladung</h1>
	<p class="error">{loadError}</p>
	<p class="muted">Frag deinen Trainer nach dem aktuellen Einladungslink.</p>
{:else if done}
	<h1>Fast geschafft! 🎉</h1>
	<div class="card stack">
		<p>Deine Anfrage für <strong>{team}</strong> ist beim Trainer angekommen.</p>
		<p>Sobald er dich freigegeben hat, meldest du dich mit deiner E-Mail-Adresse an – du bekommst dann jedes Mal einen Code per E-Mail und bleibst auf deinem Gerät angemeldet.</p>
		<div><a class="button primary" href={resolve('/admin')}>Zur Anmeldung</a></div>
	</div>
{:else}
	<h1>Konto erstellen</h1>
	<p class="muted">Einladung für <strong>{team}</strong></p>
	<form class="card stack" onsubmit={submit}>
		<label class="field">
			Wer bist du?
			<select value={form.member} onchange={(e) => pick(e.currentTarget.value)}>
				<option value="">– Mein Name fehlt in der Liste –</option>
				{#each names as n (n.id)}<option value={n.id}>{n.name}</option>{/each}
			</select>
		</label>
		{#if !form.member}
			<label class="field">Dein Name <input bind:value={form.name} placeholder="Vorname oder Spitzname" required minlength="2" maxlength="60" /></label>
		{/if}
		<label class="field">E-Mail <input type="email" autocomplete="email" bind:value={form.email} required /></label>
		<label class="check small">
			<input type="checkbox" bind:checked={form.consent} required />
			<span>
				Ich bin einverstanden, dass mein Name und meine E-Mail-Adresse für die Team-App gespeichert werden. Der Name ist
				für das Team sichtbar, die E-Mail-Adresse nur für den Trainer. Ich kann mein Konto jederzeit selbst löschen.
				Unter 16 Jahren bitte nur mit Zustimmung der Eltern.
			</span>
		</label>
		{#if error}<p class="error">{error}</p>{/if}
		<div><button class="primary" type="submit" disabled={busy || !form.consent}>Anfrage senden</button></div>
		<p class="muted small">Dein Trainer muss die Anfrage bestätigen. Ein Passwort brauchst du nicht – du meldest dich mit einem Code per E-Mail an.</p>
	</form>
{/if}
