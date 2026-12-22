<script lang="ts">
	import { CircleAlert } from '@lucide/svelte';
	import { pb, errorMessage } from '#lib/pb.ts';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { auth, avatarUrl, logout, permissionText } from '#lib/auth.svelte.ts';
	import { formatDate } from '#lib/format.ts';
	import Avatar from '#lib/components/Avatar.svelte';
	import NotifySettings from '#lib/components/NotifySettings.svelte';
	import EmailChange from '#lib/components/EmailChange.svelte';
	import { shrinkImage } from '#lib/image.ts';
	import { leaveTeam, loadMyTeams, myTeams, switchTeam } from '#lib/teams.svelte.ts';
	import { showToast } from '#lib/toast.svelte.ts';
	import type { MyTeam } from '#lib/types.ts';

	const user = $derived(auth.user!);

	let name = $state('');
	$effect(() => {
		name = user.name ?? '';
	});
	let message = $state('');
	let error = $state('');

	async function run(fn: () => Promise<unknown>, success: string) {
		message = '';
		error = '';
		try {
			await fn();
			message = success;
		} catch (e) {
			error = errorMessage(e);
		}
	}

	// Saving the record also refreshes the auth store (the SDK updates it for the logged-in user).
	const save = (body: Record<string, unknown> | FormData) =>
		pb.collection('users').update(user.id, body, { expand: 'team' });

	function saveName(e: SubmitEvent) {
		e.preventDefault();
		run(() => save({ name: name.trim() }), 'Name gespeichert.');
	}

	function uploadAvatar(e: Event & { currentTarget: HTMLInputElement }) {
		const input = e.currentTarget;
		const file = input.files?.[0];
		if (!file) return;
		run(async () => {
			// A small JPEG made on the device (see lib/image.ts) instead of the camera photo.
			const small = await shrinkImage(file);
			const form = new FormData();
			form.append('avatar', small, 'profilbild.jpg');
			await save(form);
		}, 'Profilbild gespeichert.').finally(() => (input.value = '')); // the same photo can be chosen again
	}

	// ---- Meine Teams ----------------------------------------------------------------------
	$effect(() => {
		loadMyTeams();
	});
	let teamBusy = $state(false);
	async function teamAction(fn: () => Promise<unknown>, success: string) {
		teamBusy = true;
		try {
			await fn();
			showToast(success, 'info');
		} catch (e) {
			showToast(errorMessage(e));
		} finally {
			teamBusy = false;
		}
	}
	function leave(t: MyTeam) {
		const question =
			t.status === 'pending'
				? `Anfrage für ${t.name} zurückziehen?`
				: `${t.name} verlassen? Dein Konto und deine anderen Teams bleiben. Deine Dienste, Strafen und Einträge bleiben in ${t.name}. Zurück kommst du nur mit einem neuen Einladungslink.`;
		if (!confirm(question)) return;
		teamAction(() => leaveTeam(t), t.status === 'pending' ? 'Anfrage zurückgezogen.' : `Du hast ${t.name} verlassen.`);
	}
	// Join another team: paste the invite link (or just open it – that works too).
	let inviteLink = $state('');
	const inviteKey = $derived(inviteLink.trim().match(/(?:\/join\/)?([A-Za-z0-9_-]{6,})\/?$/)?.[1] ?? '');
	function openInvite(e: SubmitEvent) {
		e.preventDefault();
		if (inviteKey) goto(resolve('/join/[key]', { key: inviteKey }));
	}

	let pw = $state({ old: '', next: '', confirm: '' });
	/** Account without an own password so far (logs in with e-mail codes): no "current password". */
	const firstPassword = $derived(!user.has_password);
	function changePassword(e: SubmitEvent) {
		e.preventDefault();
		if (pw.next !== pw.confirm) {
			error = 'Die neuen Passwörter stimmen nicht überein.';
			return;
		}
		run(async () => {
			// Changing the password ends all sessions – log in again with the new one. Sent directly
			// (not via collection().update), so the SDK doesn't refresh the auth store with the
			// session that just ended – that would reload the team data and fail.
			if (firstPassword) {
				await pb.send('/api/lockerkeeper/set-password', { method: 'POST', body: { password: pw.next, passwordConfirm: pw.confirm } });
			} else {
				await pb.send(`/api/collections/users/records/${user.id}`, {
					method: 'PATCH',
					body: { oldPassword: pw.old, password: pw.next, passwordConfirm: pw.confirm }
				});
			}
			await pb.collection('users').authWithPassword(user.email, pw.next, { expand: 'team' });
			pw = { old: '', next: '', confirm: '' };
		}, firstPassword ? 'Passwort festgelegt. Du kannst dich jetzt auch mit Passwort anmelden.' : 'Passwort geändert.');
	}
</script>

<h2>Mein Profil</h2>

{#if message}<p class="notice">{message}</p>{/if}
{#if error}<p class="error"><CircleAlert size={16} /> {error}</p>{/if}

<div class="card row" style="gap: 1rem; align-items: flex-start">
	<Avatar src={avatarUrl(user, '200x200')} size={88} alt="Profilbild" />
	<div class="stack grow">
		<div><strong>{user.name || 'Kein Name hinterlegt'}</strong></div>
		<div class="small">{user.email}</div>
		<div class="small muted">{permissionText()} · {user.expand?.team?.name ?? ''} · Konto seit {formatDate(user.created)}</div>
		<div class="row">
			<label class="button small">
				Bild hochladen
				<input type="file" accept="image/*" onchange={uploadAvatar} hidden />
			</label>
			{#if user.avatar}
				<button class="small" onclick={() => run(() => save({ avatar: null }), 'Profilbild entfernt.')}>Bild entfernen</button>
			{/if}
		</div>
	</div>
</div>

<div class="card stack">
	<h3>Meine Teams</h3>
	{#if myTeams.list.length}
		<ul class="teams">
			{#each myTeams.list as t (t.id)}
				<li>
					<span class="team-name"><strong>{t.name}</strong></span>
					{#if t.status === 'pending'}
						<span class="badge">wartet auf Freigabe</span>
					{:else if t.team === user.team}
						<span class="badge ok">aktiv</span>
					{/if}
					<span class="team-actions">
						{#if t.status === 'approved' && t.team !== user.team}
							<button class="small primary" disabled={teamBusy}
								onclick={() => teamAction(() => switchTeam(t.team), `Du bist jetzt in ${t.name}.`)}>Wechseln</button>
						{/if}
						<button class="small" disabled={teamBusy} onclick={() => leave(t)}>
							{t.status === 'pending' ? 'Zurückziehen' : 'Verlassen'}
						</button>
					</span>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="muted small" style="margin: 0">Du bist noch in keinem Team.</p>
	{/if}
	<form class="join" onsubmit={openInvite}>
		<label class="field grow">
			Weiteres Team beitreten
			<input bind:value={inviteLink} placeholder="Einladungslink des Teams einfügen" autocomplete="off" />
		</label>
		<button type="submit" disabled={!inviteKey}>Öffnen</button>
	</form>
	<p class="muted small" style="margin: 0">
		Ein Konto für alle Teams: Dienste, Strafen und alle anderen Einträge bleiben im jeweiligen Team.
	</p>
</div>

<form class="card row" onsubmit={saveName}>
	<label class="field grow">Name <input bind:value={name} placeholder="Vor- und Nachname" /></label>
	<button type="submit" disabled={name.trim() === (user.name ?? '')}>Speichern</button>
</form>

<EmailChange />

<NotifySettings />

<form class="card stack" onsubmit={changePassword}>
	<h3>{firstPassword ? 'Passwort festlegen' : 'Passwort ändern'}</h3>
	{#if firstPassword}
		<p class="small" style="margin: 0">
			Bisher meldest du dich mit einem Einmalcode per E-Mail an. Mit einem eigenen Passwort geht es auch ohne Mail – die
			Codes funktionieren trotzdem weiter.
		</p>
	{/if}
	<div class="form-grid">
		{#if !firstPassword}
			<label class="field">Aktuelles Passwort <input type="password" autocomplete="current-password" bind:value={pw.old} required /></label>
		{/if}
		<label class="field">Neues Passwort <input type="password" autocomplete="new-password" minlength="8" bind:value={pw.next} required /></label>
		<label class="field">Wiederholen <input type="password" autocomplete="new-password" minlength="8" bind:value={pw.confirm} required /></label>
	</div>
	<div><button class="primary" type="submit">{firstPassword ? 'Passwort festlegen' : 'Passwort ändern'}</button></div>
	{#if !firstPassword}
		<p class="muted small" style="margin: 0">Passwort vergessen? Melde dich einfach mit einem Einmalcode per E-Mail an.</p>
	{/if}
</form>


<div class="card stack">
	<h3>Konto löschen</h3>
	<p class="small" style="margin: 0">
		Löscht dein Konto mit E-Mail-Adresse – in allen deinen Teams. Dein Name in den Mitgliederlisten und die Einträge der
		Dienst- und Kassenlisten bleiben für die Teams erhalten. Nur ein Team verlassen: oben bei „Meine Teams“.
	</p>
	<div>
		<button
			class="small danger"
			onclick={() => {
				if (!confirm('Konto wirklich löschen? Du kannst dich danach nicht mehr anmelden.')) return;
				run(async () => {
					await pb.collection('users').delete(user.id);
					logout();
					goto(resolve('/'));
				}, 'Konto gelöscht.');
			}}
		>
			Mein Konto löschen
		</button>
	</div>
</div>

<style>
	.teams {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.teams li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem 0.6rem;
		padding: 0.45rem 0;
		border-bottom: 1px solid var(--line);
	}
	.teams li:last-child {
		border-bottom: 0;
	}
	.team-name {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.team-actions {
		display: flex;
		gap: 0.4rem;
		margin-left: auto;
	}
	.join {
		display: flex;
		gap: 0.5rem;
		align-items: flex-end;
	}
	.join .grow {
		flex: 1;
		min-width: 0;
	}
</style>
