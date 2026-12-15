<script lang="ts">
	import { CircleAlert } from '@lucide/svelte';
	import { pb, errorMessage } from '#lib/pb.ts';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { auth, avatarUrl, logout, permissionText } from '#lib/auth.svelte.ts';
	import { formatDate } from '#lib/format.ts';
	import Avatar from '#lib/components/Avatar.svelte';
	import NotifySettings from '#lib/components/NotifySettings.svelte';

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
		const file = e.currentTarget.files?.[0];
		if (!file) return;
		const form = new FormData();
		form.append('avatar', file);
		run(() => save(form), 'Profilbild gespeichert.');
	}

	let pw = $state({ old: '', next: '', confirm: '' });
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
			await pb.send(`/api/collections/users/records/${user.id}`, {
				method: 'PATCH',
				body: { oldPassword: pw.old, password: pw.next, passwordConfirm: pw.confirm }
			});
			await pb.collection('users').authWithPassword(user.email, pw.next, { expand: 'team' });
			pw = { old: '', next: '', confirm: '' };
		}, 'Passwort geändert.');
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

<form class="card row" onsubmit={saveName}>
	<label class="field grow">Name <input bind:value={name} placeholder="Vor- und Nachname" /></label>
	<button type="submit" disabled={name.trim() === (user.name ?? '')}>Speichern</button>
</form>

<NotifySettings />

<form class="card stack" onsubmit={changePassword}>
	<h3>Passwort ändern</h3>
	<div class="form-grid">
		<label class="field">Aktuelles Passwort <input type="password" autocomplete="current-password" bind:value={pw.old} required /></label>
		<label class="field">Neues Passwort <input type="password" autocomplete="new-password" minlength="8" bind:value={pw.next} required /></label>
		<label class="field">Wiederholen <input type="password" autocomplete="new-password" minlength="8" bind:value={pw.confirm} required /></label>
	</div>
	<div><button type="submit">Passwort ändern</button></div>
</form>


<h3>Konto löschen</h3>
<div class="card stack">
	<p class="small" style="margin: 0">
		Löscht deinen Zugang mit E-Mail-Adresse. Dein Name in der Mitgliederliste und die Einträge der Dienst- und Kassenlisten
		bleiben für das Team erhalten.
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
</style>
