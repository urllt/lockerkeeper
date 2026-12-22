<script lang="ts">
	// Profile: change the own e-mail address. A 6-digit code goes to the NEW address; only with it
	// the change counts – then login codes and all notifications go there.
	import { pb, errorMessage } from '../pb';
	import { auth } from '../auth.svelte';
	import { showToast } from '../toast.svelte';
	import { codeDigits } from '../validation';
	import type { StaffUser } from '../types';

	const user = $derived(auth.user!);
	let email = $state('');
	let sentTo = $state('');
	let code = $state('');
	let error = $state('');
	let busy = $state(false);

	function explain(err: unknown) {
		const status = (err as { status?: number }).status;
		return status === 429 ? 'Zu viele Versuche. Bitte warte ein paar Minuten.' : errorMessage(err);
	}

	async function requestCode(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		error = '';
		try {
			const res = await pb.send<{ email: string }>('/api/lockerkeeper/email-change/request', { method: 'POST', body: { email: email.trim() } });
			sentTo = res.email;
			code = '';
		} catch (err) {
			error = explain(err);
		} finally {
			busy = false;
		}
	}

	async function confirm(e: SubmitEvent) {
		e.preventDefault();
		if (code.length !== 6) {
			error = 'Der Code hat 6 Ziffern – bitte vollständig eingeben.';
			return;
		}
		busy = true;
		error = '';
		try {
			// Answers like a login: the session continues with the new address.
			const res = await pb.send<{ token: string; record: StaffUser }>('/api/lockerkeeper/email-change/confirm', { method: 'POST', body: { code } });
			pb.authStore.save(res.token, res.record as never);
			await pb.collection('users').authRefresh({ expand: 'team' });
			showToast(`E-Mail-Adresse geändert. Anmelde-Codes und Benachrichtigungen gehen jetzt an ${res.record.email}.`, 'info');
			cancel();
		} catch (err) {
			error = explain(err);
		} finally {
			busy = false;
		}
	}

	function cancel() {
		sentTo = '';
		email = '';
		code = '';
		error = '';
	}
</script>

<div class="card stack">
	<h3>E-Mail-Adresse</h3>
	<p class="small" style="margin: 0">
		Jetzt: <strong>{user.email}</strong> – dorthin gehen Anmelde-Codes und alle Benachrichtigungen.
	</p>
	{#if !sentTo}
		<form class="row" onsubmit={requestCode}>
			<label class="field grow">
				Neue E-Mail-Adresse
				<input type="email" autocomplete="email" bind:value={email} required maxlength="200" />
			</label>
			<button type="submit" disabled={busy || !email.trim()}>Code senden</button>
		</form>
		<p class="muted small" style="margin: 0">
			Zur Bestätigung bekommst du einen Code an die neue Adresse. Erst danach wird sie verwendet.
		</p>
	{:else}
		<p class="notice" style="margin: 0">
			Wir haben einen 6-stelligen Code an <strong>{sentTo}</strong> geschickt (auch im Spam-Ordner nachsehen). Er gilt
			15 Minuten.
		</p>
		<form class="row" onsubmit={confirm}>
			<label class="field grow">
				Code
				<input inputmode="numeric" autocomplete="one-time-code" bind:value={() => code, (v) => (code = codeDigits(v))} required />
			</label>
			<button class="primary" type="submit" disabled={busy}>Bestätigen</button>
			<button type="button" class="small" onclick={cancel}>Abbrechen</button>
		</form>
		<p class="muted small" style="margin: 0">
			Kein Code angekommen? <button type="button" class="link" onclick={() => (sentTo = '')}>Adresse prüfen und neu senden</button>
		</p>
	{/if}
	{#if error}<p class="error" style="margin: 0">{error}</p>{/if}
</div>
