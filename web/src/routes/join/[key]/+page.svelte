<script lang="ts">
	// Registration via the team invite link. Creates a pending account; a coach approves it.
	// Already logged in (account of another team): the same account asks to join this team too.
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { pb, errorMessage } from '#lib/pb.ts';
	import { auth } from '#lib/auth.svelte.ts';

	const key = $derived(page.params.key ?? '');

	let team = $state('');
	let names = $state<{ id: string; name: string }[]>([]);
	let loadError = $state('');
	let loading = $state(true);
	/** The logged-in account's state in this team: '' (not in it), 'pending' or 'approved'. */
	let mine = $state('');

	let form = $state({ member: '', name: '', email: '' });
	let error = $state('');
	let done = $state(false);
	let busy = $state(false);

	$effect(() => {
		const k = key;
		loading = true;
		void auth.user?.id;
		pb.send<{ team: string; members: { id: string; name: string }[]; mine?: string }>(
			`/api/lockerkeeper/invite/${encodeURIComponent(k)}`,
			{}
		)
			.then((res) => {
				team = res.team;
				names = res.members;
				mine = res.mine ?? '';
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
			if (auth.user) {
				await pb.send('/api/lockerkeeper/join', { method: 'POST', body: { invite: key, member: form.member } });
			} else {
				await pb.send('/api/lockerkeeper/register', {
					method: 'POST',
					body: { invite: key, member: form.member, name: form.name.trim(), email: form.email.trim() }
				});
			}
			done = true;
		} catch (err) {
			const status = (err as { status?: number }).status;
			error = status === 429 ? 'Zu viele Anfragen. Bitte versuche es in einer Minute erneut.' : errorMessage(err);
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>{auth.user ? 'Team beitreten' : 'Konto erstellen'} – {team || 'Team'}</title></svelte:head>

{#if loading}
	<p class="muted">Lade …</p>
{:else if loadError}
	<h1>Einladung</h1>
	<p class="error">{loadError}</p>
	<p class="muted">Frag deinen Trainer nach dem aktuellen Einladungslink.</p>
{:else if done && auth.user}
	<h1>Anfrage gesendet</h1>
	<div class="card stack">
		<p>Deine Anfrage für <strong>{team}</strong> ist beim Trainer angekommen.</p>
		<p>
			Sobald er dich freigibt, erscheint <strong>{team}</strong> bei dir unter „Meine Teams“ – dann kannst du mit einem
			Klick zwischen deinen Teams wechseln. Ein zweites Konto brauchst du nicht.
		</p>
		<div><a class="button primary" href={resolve('/admin/profile')}>Zu meinen Teams</a></div>
	</div>
{:else if done}
	<h1>Fast fertig</h1>
	<div class="card stack">
		<p>Deine Anfrage für <strong>{team}</strong> ist beim Trainer angekommen.</p>
		<p>Sobald er dich freigeschaltet hat, meldest du dich mit deiner E-Mail-Adresse an.</p>
		<p class="muted small">
			Anmelden kannst du dich immer mit einem Einmalcode per E-Mail. Wenn du lieber ein Passwort nutzt, legst du es nach
			der ersten Anmeldung in deinem Profil fest.
		</p>
		<div><a class="button primary" href={resolve('/login')}>Zur Anmeldung</a></div>
	</div>
{:else if auth.user && mine === 'approved'}
	<h1>{team}</h1>
	<div class="card stack">
		<p>Du bist schon in <strong>{team}</strong>.</p>
		<div><a class="button primary" href={resolve('/admin/profile')}>Zu meinen Teams</a></div>
	</div>
{:else if auth.user}
	<h1>Team beitreten</h1>
	<p class="muted">Einladung für <strong>{team}</strong></p>
	<form class="card stack" onsubmit={submit}>
		<p style="margin: 0">
			Du bist angemeldet als <strong>{auth.user.name || auth.user.email}</strong>. Mit deinem Konto kannst du in mehreren
			Teams sein – Dienste, Strafen und alles andere bleiben dabei im jeweiligen Team.
		</p>
		{#if mine === 'pending'}<p class="notice" style="margin: 0">Deine Anfrage wartet schon auf den Trainer. Du kannst deinen Namen hier noch ändern.</p>{/if}
		<label class="field">
			Wer bist du in diesem Team?
			<select value={form.member} onchange={(e) => pick(e.currentTarget.value)}>
				<option value="">– Mein Name fehlt in der Liste –</option>
				{#each names as n (n.id)}<option value={n.id}>{n.name}</option>{/each}
			</select>
		</label>
		{#if error}<p class="error">{error}</p>{/if}
		<div><button class="primary" type="submit" disabled={busy}>Mit meinem Konto beitreten</button></div>
		<p class="muted small">Der Trainer von {team} gibt dich frei. Danach wechselst du oben über „Team“ oder in deinem Profil.</p>
	</form>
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
		{#if error}<p class="error">{error}</p>{/if}
		<div><button class="primary" type="submit" disabled={busy}>Anfrage senden</button></div>
		<p class="muted small">Kein Passwort nötig. Du bekommst einen Code per E-Mail.</p>
	</form>
	<p class="small">
		Schon ein Konto aus einem anderen Team?
		<a href={`${resolve('/login')}?next=${encodeURIComponent(page.url.pathname)}`}>Anmelden und mit diesem Konto beitreten</a>
	</p>
{/if}
